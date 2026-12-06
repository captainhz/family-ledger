"""Bounded XLSX and ZIP extraction, without external libraries."""
import base64
import csv
from datetime import datetime, timedelta
import io
from pathlib import PurePosixPath
import zipfile
from xml.etree import ElementTree as ET

LIMIT = 20 * 1024 * 1024
NS = {"x": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}


def archive_bytes(raw):
    archive = zipfile.ZipFile(io.BytesIO(raw))
    if len(archive.infolist()) > 2000 or sum(i.file_size for i in archive.infolist()) > LIMIT:
        archive.close()
        raise ValueError("解压后文件过大")
    return archive


def xlsx_text(raw):
    with archive_bytes(raw) as archive:
        names = archive.namelist()
        strings = []
        if "xl/sharedStrings.xml" in names:
            root = ET.fromstring(archive.read("xl/sharedStrings.xml"))
            strings = ["".join(node.itertext()) for node in root.findall("x:si", NS)]
        date_styles = set()
        if "xl/styles.xml" in names:
            root = ET.fromstring(archive.read("xl/styles.xml"))
            formats = {int(n.attrib["numFmtId"]): n.attrib.get("formatCode", "") for n in root.findall("x:numFmts/x:numFmt", NS)}
            for i, node in enumerate(root.findall("x:cellXfs/x:xf", NS)):
                fmt = int(node.attrib.get("numFmtId", 0))
                if fmt in (14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47) or any(c in formats.get(fmt, "").lower() for c in ("yy", "dd", "hh")):
                    date_styles.add(i)
        epoch = datetime(1899, 12, 30)
        if "xl/workbook.xml" in names:
            workbook = ET.fromstring(archive.read("xl/workbook.xml"))
            properties = workbook.find("x:workbookPr", NS)
            if properties is not None and properties.get("date1904") in ("1", "true"):
                epoch = datetime(1904, 1, 1)
        sheets = sorted(n for n in names if n.startswith("xl/worksheets/sheet") and n.endswith(".xml"))
        output = io.StringIO()
        writer = csv.writer(output)
        for name in sheets:
            root = ET.fromstring(archive.read(name))
            for row in root.findall("x:sheetData/x:row", NS):
                values = []
                for cell in row.findall("x:c", NS):
                    column = "".join(c for c in cell.attrib.get("r", "A1") if c.isalpha())
                    index = 0
                    for char in column:
                        index = index * 26 + ord(char.upper()) - 64
                    if index > 512:
                        raise ValueError("表格列数超过限制")
                    while len(values) < index:
                        values.append("")
                    value = cell.findtext("x:v", "", NS)
                    kind = cell.attrib.get("t")
                    if kind == "s":
                        value = strings[int(value)] if value else ""
                    elif kind == "inlineStr":
                        node = cell.find("x:is", NS)
                        value = "".join(node.itertext()) if node is not None else ""
                    elif value and int(cell.attrib.get("s", -1)) in date_styles:
                        number = float(value)
                        if not 0 <= number <= 200000:
                            raise ValueError("表格日期超出范围")
                        value = (epoch + timedelta(days=number)).strftime("%Y-%m-%d %H:%M:%S")
                    if values:
                        values[-1] = value
                writer.writerow(values)
        return output.getvalue()


def decode(raw):
    try:
        return raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return raw.decode("gb18030")


def parse_file(body):
    name = body.get("name", "")
    raw = base64.b64decode(body.get("content", ""), validate=True)
    if len(raw) > 5 * 1024 * 1024:
        raise ValueError("文件超过 5 MB")
    suffix = PurePosixPath(name).suffix.lower()
    if suffix == ".xlsx":
        return {"text": xlsx_text(raw), "name": name}
    if suffix != ".zip":
        raise ValueError("请选择 XLSX 或 ZIP")
    with archive_bytes(raw) as archive:
        files = [i for i in archive.infolist() if not i.is_dir() and not i.filename.startswith("__MACOSX/") and PurePosixPath(i.filename).suffix.lower() in (".csv", ".tsv", ".txt", ".xlsx")]
        if len(files) != 1:
            raise ValueError("ZIP 中需恰好包含一份账单文件，请解压后分别导入")
        info = files[0]
        password = body.get("password", "")
        if not isinstance(password, str) or len(password) > 128:
            raise ValueError("解压密码无效")
        try:
            content = archive.read(info, pwd=password.encode() if password else None)
        except (RuntimeError, NotImplementedError):
            raise ValueError("无法解压，请检查密码；AES 加密 ZIP 请先在本机解压")
        return {"text": xlsx_text(content) if info.filename.lower().endswith(".xlsx") else decode(content), "name": PurePosixPath(info.filename).name}
