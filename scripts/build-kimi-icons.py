"""Rebuild committed Kimi PNGs from the user-supplied vector source and asset manifest.
Requires svglib, reportlab and PyMuPDF in the current Python environment.
Never reads household data or login credentials.
"""
import json,io
from pathlib import Path
from xml.etree import ElementTree as ET
from svglib.svglib import svg2rlg
from reportlab.graphics import renderPDF
import fitz
root=Path(__file__).resolve().parent.parent;source=json.loads((root/'design/kimi-category-vectors.json').read_text())
needed={tuple(key.rsplit('-',1)) for key in json.loads((root/'design/kimi-asset-variants.json').read_text())}
assets=root/'miniprogram/assets/category-kimi';manifest={}
for key,tone in sorted(needed):
 color=source['tones'][tone][0]
 for style in ['line','solid']:
  tree=ET.fromstring('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24">'+source['icons'][key]['svg']+'</svg>')
  for element in list(tree.iter())[1:]:
   cl=element.attrib.pop('class','');element.set('stroke',color);element.set('stroke-width','1.65' if style=='line' else '1.9');element.set('stroke-linecap','round');element.set('stroke-linejoin','round');element.set('fill',color if 'fill' in cl else 'none');element.set('fill-opacity','.45' if style=='solid' and 'fill' in cl else '0')
  drawing=svg2rlg(io.BytesIO(ET.tostring(tree)));pdf=renderPDF.drawToString(drawing)
  document=fitz.open(stream=pdf,filetype='pdf');page=document[0];pix=page.get_pixmap(matrix=fitz.Matrix(96/page.rect.width,96/page.rect.height),alpha=True)
  file=assets/style/tone/(key+'.png');file.parent.mkdir(parents=True,exist_ok=True);pix.save(file);document.close()
 manifest[key+'-'+tone]=True
(root/'miniprogram/utils/kimi-asset-manifest.js').write_text('module.exports = '+json.dumps(manifest,separators=(',',':'))+';\n')
print('Generated',len(needed)*2,'PNG assets, bytes',sum(f.stat().st_size for f in assets.rglob('*.png')))

(root/'miniprogram/utils/kimi-icon-labels.js').write_text('module.exports = '+json.dumps({k:v['label'] for k,v in source['icons'].items()},ensure_ascii=False,indent=2)+';\n')
