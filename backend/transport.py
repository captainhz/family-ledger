"""Opt-in compact transport. Evidence stays in the original database records.

References are resolved only against the authenticated household's current state.
Unknown references fail closed; they can never become stored image contents.
"""
import hashlib

PREFIX='ledger-evidence:'

def reference(value):
    return PREFIX+hashlib.sha256(value.encode()).hexdigest()

def compact(value):
    if isinstance(value,dict):
        return {k:reference(v) if k=='evidence' and isinstance(v,str) and v.startswith('data:image/') else compact(v) for k,v in value.items()}
    if isinstance(value,list):return [compact(v) for v in value]
    return value

def evidence_index(value):
    found={}
    def visit(x):
        if isinstance(x,dict):
            for k,v in x.items():
                if k=='evidence' and isinstance(v,str) and v.startswith('data:image/'):
                    found[reference(v)]=v
                else:visit(v)
        elif isinstance(x,list):
            for item in x:visit(item)
    visit(value)
    return found

def expand(value,index):
    if isinstance(value,dict):
        result={}
        for k,v in value.items():
            if k=='evidence' and isinstance(v,str) and v.startswith(PREFIX):
                if v not in index:raise ValueError('截图引用已失效，请刷新后核对；未保存任何修改')
                result[k]=index[v]
            else:result[k]=expand(v,index)
        return result
    if isinstance(value,list):return [expand(v,index) for v in value]
    return value
