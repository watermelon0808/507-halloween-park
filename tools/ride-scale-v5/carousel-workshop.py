"""Separate source-derived carousel art in the workshop. Does not write game files."""
import argparse
from pathlib import Path
import sys
import hashlib
import json
import math

import bpy
import numpy as np
from mathutils import Matrix, Vector


ROOT=Path(__file__).resolve().parents[2]
ART=ROOT/"output/main-park-v5/asset-generation/carousel"
SOURCE=ART/"tripo-raw/model.glb"
EXPECTED_SHA="ed454dcf4074377640d0b2655249cb73d86d9b62c28978079e46da5bc04d422a"
TARGET=27.71


def buffer(array,attribute,length,dtype,size):
    result=np.empty(length*size,dtype=dtype)
    array.foreach_get(attribute,result)
    return result.reshape(length,size) if size>1 else result


def islands(pos,mesh):
    unique,ids=np.unique(pos,axis=0,return_inverse=True)
    ids=ids.reshape(-1)
    parent=list(range(len(unique)))
    def find(k):
        while parent[k]!=k:
            parent[k]=parent[parent[k]]
            k=parent[k]
        return k
    edges=buffer(mesh.edges,"vertices",len(mesh.edges),np.int32,2)
    for a,b in ids[edges].tolist():
        a,b=find(a),find(b)
        if a!=b:
            parent[b]=a
    return np.array([find(i) for i in range(len(unique))],dtype=np.int32)[ids]


def fit_round_eave(pos):
    band=pos[(pos[:,2]>.035)&(pos[:,2]<.105),:2].astype(float)
    center=(band.max(0)+band.min(0))*.5
    for _ in range(4):
        v=band-center
        distance=np.linalg.norm(v,axis=1)
        bins=(np.arctan2(v[:,1],v[:,0])*(180/np.pi)+180).astype(int)%360
        pick=[]
        for k in range(360):
            entries=np.flatnonzero(bins==k)
            if len(entries):
                pick.append(entries[np.argmax(distance[entries])])
        outer=band[pick]
        fit=np.linalg.lstsq(np.c_[2*outer,np.ones(len(outer))],
                            (outer**2).sum(1),rcond=None)[0]
        center=fit[:2]
    r=np.linalg.norm(outer-center,axis=1)
    return center,.5*(np.percentile(r,50)*2),r


class Surface:
    def __init__(self,raw):
        self.raw=raw
        me=raw.data
        self.p=buffer(me.vertices,"co",len(me.vertices),np.float32,3)
        assert all(p.loop_total==3 for p in me.polygons)
        self.faces=buffer(me.loops,"vertex_index",len(me.loops),np.int32,1).reshape(-1,3)
        self.uv=buffer(me.uv_layers.active.uv,"vector",len(me.loops),np.float32,2).reshape(-1,3,2)
        self.normal=buffer(me.corner_normals,"vector",len(me.loops),np.float32,3).reshape(-1,3,3)
        self.centers=self.p[self.faces].mean(axis=1)
        by_vertex=islands(self.p,me)
        root=by_vertex[self.faces[:,0]]
        keys,counts=np.unique(root,return_counts=True)
        ranked=keys[np.argsort(-counts)]
        self.rank=np.zeros(len(root),np.int32)
        for rank,key in enumerate(ranked):
            self.rank[root==key]=rank+1

    def take(self,label,mask,collection):
        face_ids=np.flatnonzero(mask)
        if len(face_ids)==0:
            raise ValueError("empty source face selection: "+label)
        src=self.faces[face_ids]
        kept,remapped=np.unique(src,return_inverse=True)
        me=bpy.data.meshes.new(label)
        me.from_pydata(self.p[kept].tolist(),[],remapped.reshape(-1,3).tolist(),shade_flat=False)
        me.materials.append(self.raw.data.materials[0])
        me.uv_layers.new(name="UVMap").uv.foreach_set("vector",self.uv[face_ids].reshape(-1))
        me.normals_split_custom_set(self.normal[face_ids].reshape(-1,3).tolist())
        obj=bpy.data.objects.new(label,me)
        collection.objects.link(obj)
        obj["source_task"]="f9102461-ce2e-4ee7-a3d7-e93df9120ab0"
        obj["source_faces"]=len(face_ids)
        return obj


def export_only(objects,path):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active=objects[0]
    bpy.ops.export_scene.gltf(filepath=str(path),use_selection=True,export_animations=False,
                              export_yup=True,export_normals=True,export_texcoords=True,
                              export_materials="EXPORT")


def isolated_shapes(s, include):
    """Geometric components in a cut band, crossing UV seams but not air gaps."""
    active=np.flatnonzero(include)
    faces=s.faces[active]
    selected,ii=np.unique(faces,return_inverse=True)
    unique,jj=np.unique(s.p[selected],axis=0,return_inverse=True)
    welded=jj.reshape(-1)[ii].reshape(-1,3)
    parents=list(range(len(unique)))
    def root(i):
        while parents[i]!=i:
            parents[i]=parents[parents[i]]
            i=parents[i]
        return i
    for a,b,c in welded.tolist():
        i,j,k=root(a),root(b),root(c)
        if i!=j:
            parents[j]=i
        if k!=i:
            parents[k]=i
    face_ids=np.array([root(i) for i in welded[:,0]])
    keys,counts=np.unique(face_ids,return_counts=True)
    return [active[face_ids==key] for key in keys[np.argsort(-counts)]]


def run():
    parser=argparse.ArgumentParser()
    parser.add_argument("--part-studies",type=Path)
    opts=parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    assert hashlib.sha256(SOURCE.read_bytes()).hexdigest()==EXPECTED_SHA
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(SOURCE),import_pack_images=True)
    raw=next(obj for obj in bpy.context.scene.objects if obj.type=="MESH")
    s=Surface(raw)
    col=bpy.data.collections.new("Source art")
    bpy.context.scene.collection.children.link(col)
    ctr,rad,eave=fit_round_eave(s.p)
    units=TARGET/(2*rad)
    bottom=s.p[:,2].min()
    print("Canopy and footprint",ctr.tolist(),rad,units,"ground",bottom)
    if opts.part_studies:
        out=opts.part_studies.resolve()
        out.mkdir(parents=True,exist_ok=True)
        for rank in range(2,int(s.rank.max())+1):
            part=s.take("Source island "+str(rank),s.rank==rank,col)
            export_only([part],out/f"island-{rank}.glb")
        r=np.linalg.norm(s.centers[:,:2]-ctr,axis=1)
        band=(r>=.135)&(r<.37)&(s.centers[:,2]>-.256)&(s.centers[:,2]<-.073)
        print("CANDIDATES")
        for idx,ids in enumerate(isolated_shapes(s,band)[:15]):
            pp=s.p[s.faces[ids]].reshape(-1,3)
            print(idx,len(ids),pp.min(0),pp.max(0))
            if idx<10:
                part=s.take("cut-"+str(idx),np.isin(np.arange(len(s.faces)),ids),col)
                export_only([part],out/f"cut-{idx}.glb")
        return
    raise RuntimeError("select a workshop operation")


if __name__=="__main__":
    run()
