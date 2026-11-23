from pathlib import Path
def support_cloth(weights,p):
    """Keep the T-shirt side seams with the ribcage when the upper arm lifts."""
    x,y,z=p
    def ramp(a,b,v):
        w=max(0,min(1,(v-a)/(b-a)))
        return w*w*(3-2*w)
    shoulder=ramp(.688,.795,z)
    fit=ramp(.098-.027*shoulder, .119-.030*shoulder,abs(x))
    if fit>=1:return weights
    out=weights.copy();back=0.
    for key,value in weights.items():
        if key.startswith(('Shoulder_','UpperArm_','ForeArm_','Hand_')):
            out[key]=value*fit;back+=value*(1-fit)
    upper=ramp(.636,.732,z)
    out['Spine']=out.get('Spine',0.)+back*(1-upper)
    out['Chest']=out.get('Chest',0.)+back*upper
    return out
