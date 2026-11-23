/**
 * Synchronize the visitor's volume-preserving joints after procedural posing or
 * crossfading. Call the returned function after the mixer and any IK updates.
 * Authored clips already include the support tracks for ordinary GLB players.
 */
export function createHandVolumeUpdate(root) {
    let mesh;
    root.traverse(object => {
        if (object.isSkinnedMesh && object.name === 'VisitorArms') mesh = object;
    });
    if (!mesh) throw Error('VisitorArms skin is missing');
    const skeleton=mesh.skeleton;
    const bones = new Map(skeleton.bones.map((bone,index) => [bone.name, {bone,index}]));
    function restRotation(bone) {
        const inverse = skeleton.boneInverses[bones.get(bone.name).index];
        const local = inverse.clone().invert();
        if (bone.parent.isBone) local.premultiply(skeleton.boneInverses[bones.get(bone.parent.name).index]);
        const q = bone.quaternion.clone();
        local.decompose(bone.position.clone(), q, bone.scale.clone());
        return q;
    }
    const supports=JSON.parse(mesh.userData.visitor_joint_supports);
    const pairs=supports.map(([name,source,fraction]) => {
        const driver=bones.get(source)?.bone, bone=bones.get(name)?.bone;
        if (!bone || !driver || bone.parent!==driver.parent) throw Error('Unexpected support joint '+name);
        return {bone,driver,fraction,reference:restRotation(driver).invert(),rest:restRotation(bone)};
    });
    const delta=pairs[0].driver.quaternion.clone();
    const part=delta.clone();
    return function updateHandVolume() {
        for (const {bone,driver,reference,rest,fraction} of pairs) {
            delta.copy(reference).multiply(driver.quaternion).normalize();
            part.identity().slerp(delta,fraction);
            bone.quaternion.copy(rest).multiply(part);
        }
    };
}
