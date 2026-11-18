"""Build a lightweight right-arm teaching atlas from the official IS-A OBJ archive.

Usage: python build_atlas.py isa_BP3D_4.0_obj_99.zip atlas.json
Dependencies: numpy, vtk. Viewer and data format have no runtime dependencies.
"""
import argparse
import hashlib
import json
import re
import tempfile
import zipfile
from pathlib import Path

import numpy as np
import vtk
from vtk.util.numpy_support import vtk_to_numpy

from catalog import structures


def simplify(asset, face_budget):
    reader = vtk.vtkOBJReader()
    with tempfile.NamedTemporaryFile(suffix=".obj") as file:
        file.write(asset)
        file.flush()
        reader.SetFileName(file.name)
        reader.Update()
    triangulation = vtk.vtkTriangleFilter()
    triangulation.SetInputConnection(reader.GetOutputPort())
    triangulation.Update()
    original = triangulation.GetOutput()
    source = vtk_to_numpy(original.GetPoints().GetData())
    reducer = vtk.vtkQuadricDecimation()
    reducer.SetInputData(original)
    reducer.SetTargetReduction(max(0, 1 - face_budget / original.GetNumberOfPolys()))
    reducer.VolumePreservationOn()
    reducer.Update()
    output = reducer.GetOutput()
    vertices = vtk_to_numpy(output.GetPoints().GetData())
    faces = vtk_to_numpy(output.GetPolys().GetConnectivityArray()).reshape(-1,3)
    return source.copy(), np.round(vertices.astype(float), 1).tolist(), faces.tolist()


def extreme(points, upper):
    edge = np.quantile(points[:,2], 0.90 if upper else 0.10)
    return np.median(points[points[:,2]>=edge if upper else points[:,2]<=edge],axis=0)


def make_rest(meshes):
    # Centers approximate visible joint landmarks. They are not digitized
    # glenohumeral or elbow rotation centers from the atlas authors.
    shoulder = extreme(meshes["humerus"], True)
    elbow = np.mean([extreme(meshes["humerus"],False),extreme(meshes["radius"],True)],axis=0)
    wrist = np.mean([extreme(meshes[k], False) for k in ("radius","ulna")],axis=0)
    rest = dict(shoulder=shoulder, elbow=elbow, wrist=wrist)
    for digit in ("thumb","index","middle","ring","pinky"):
        joints = [("Mcp","Meta","Prox"),("Pip","Prox","Mid"),("Dip","Mid","Dist")]
        if digit=="thumb":
            joints = [("Mcp","Meta","Prox"),("Ip","Prox","Dist")]
            rest["thumbCmc"] = extreme(meshes["thumbMeta"],True)
        for name,a,b in joints:
            rest[digit+name] = (extreme(meshes[digit+a],False)+extreme(meshes[digit+b],True))/2
        rest[digit+"Tip"] = extreme(meshes[digit+"Dist"],False)
    rest["oppositeShoulder"] = shoulder*np.array([-1,1,1])
    rest["inferior"] = (shoulder+rest["oppositeShoulder"])/2 + np.array([0,0,-280])
    return {k:np.round(v,2).tolist() for k,v in rest.items()}


def build(source, destination):
    bag, meshes = [], {}
    with zipfile.ZipFile(source) as archive:
        for entry in structures():
            for eid in entry.elements:
                data = archive.read(f"isa_BP3D_4.0_obj_99/{eid}.obj")
                header = data[:1600].decode("ascii")
                def field(name):
                    return re.search(r"^# "+name+r"\s*:\s*(.+?)\s*$",header,re.M)[1]
                full,vertices,faces = simplify(data,entry.budget)
                if len(faces)<4 or not np.isfinite(vertices).all():
                    raise ValueError(f"{eid} has invalid reduced geometry")
                meshes[entry.group] = full
                bag.append(dict(id=eid,fma=field("Concept ID"),label=entry.label,
                    name=field("English name"),group=entry.group,segment=entry.segment,
                    layer=entry.layer,sha256=hashlib.sha256(data).hexdigest(),
                    vertices=vertices,faces=faces))
    dataset=dict(version=1,rest=make_rest(meshes),structures=bag)
    destination.write_text(json.dumps(dataset,ensure_ascii=False,separators=(",",":"))+"\n")
    print(len(bag),"structures;", sum(len(s["faces"]) for s in bag),"triangles")


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("source",type=Path)
    parser.add_argument("destination",type=Path)
    args=parser.parse_args()
    build(args.source,args.destination)
