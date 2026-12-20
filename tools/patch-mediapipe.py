#!/usr/bin/env python3
"""Rebuild extension/vendor/face_mesh_solution_simd_wasm_bin.js from the upstream npm package.

Chrome extensions (Manifest V3) forbid building functions from strings at runtime
(no eval / new Function). The upstream MediaPipe WebAssembly glue code does that in
three places. This script replaces them with equivalent plain closures.

Usage:
    npm pack @mediapipe/face_mesh@0.4.1633559619 && tar -xzf mediapipe-face_mesh-*.tgz
    python3 tools/patch-mediapipe.py package/face_mesh_solution_simd_wasm_bin.js
    # then copy the patched file into extension/vendor/
"""
import re
import sys

NEW_CRAFT = r'''function craftInvokerFunction(humanName,argTypes,classType,cppInvokerFunc,cppTargetFunc){var argCount=argTypes.length;if(argCount<2){throwBindingError("argTypes array size mismatch! Must at least get return value and 'this' types!")}var isClassMethodFunc=argTypes[1]!==null&&classType!==null;var needsDestructorStack=false;for(var i=1;i<argTypes.length;++i){if(argTypes[i]!==null&&argTypes[i].destructorFunction===undefined){needsDestructorStack=true;break}}var returns=argTypes[0].name!=="void";var retType=argTypes[0];var classParam=argTypes[1];var nArgs=argCount-2;var thisOffset=isClassMethodFunc?1:0;return function(){if(arguments.length!==nArgs){throwBindingError("function "+humanName+" called with "+arguments.length+" arguments, expected "+nArgs+" args!")}var destructors=needsDestructorStack?[]:null;var wired=[cppTargetFunc];if(isClassMethodFunc){wired.push(classParam.toWireType(destructors,this))}for(var i=0;i<nArgs;++i){wired.push(argTypes[i+2].toWireType(destructors,arguments[i]))}var rv=cppInvokerFunc.apply(null,wired);if(needsDestructorStack){runDestructors(destructors)}else{for(var i=isClassMethodFunc?1:2;i<argTypes.length;++i){var df=argTypes[i].destructorFunction;if(df!==null){var wi=1+(i===1?0:thisOffset+(i-2));df(wired[wi])}}}if(returns){return retType.fromWireType(rv)}}}'''

NEW_EMVAL = r'''function __emval_get_method_caller(argCount,argTypes){var types=__emval_lookupTypes(argCount,argTypes);var retType=types[0];var n=argCount-1;var offsets=[];var offset=0;for(var i=0;i<n;++i){offsets.push(offset);offset+=types[i+1]["argPackAdvance"]}var caller=function(handle,name,destructors,args){var a=[];for(var i=0;i<n;++i){a.push(types[i+1].readValueFromPointer(args+offsets[i]))}var rv=handle[name].apply(handle,a);for(var i=0;i<n;++i){if(types[i+1]["deleteObject"]){types[i+1].deleteObject(a[i])}}if(!retType.isVoid){return retType.toWireType(destructors,rv)}};return __emval_addMethodCaller(caller)}'''


def patch(path):
    s = open(path, encoding="utf-8").read()
    # 1. embind createNamedFunction: return the body directly instead of new Function(...)
    s, n = re.subn(r'return new Function\("body".*?\)\(body\)', "return body", s, count=1, flags=re.S)
    assert n == 1, "createNamedFunction pattern not found (different upstream version?)"
    # 2. embind craftInvokerFunction: closure instead of generated source
    a = s.index("function craftInvokerFunction")
    b = s.index("function heap32VectorToArray", a)
    s = s[:a] + NEW_CRAFT + s[b:]
    # 3. emval method caller: closure instead of generated source
    a = s.index("function __emval_get_method_caller")
    b = s.index("function __emval_incref", a)
    s = s[:a] + NEW_EMVAL + s[b:]
    open(path, "w", encoding="utf-8").write(s)
    print(path, "patched; remaining string-built functions:", len(re.findall(r"new_\(Function", s)))


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    for p in sys.argv[1:]:
        patch(p)
