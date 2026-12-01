#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright 2026 SUPER SOLUTION LABS INC
"""Writes the Word fixtures used by tests/docx-import.test.ts into tests/fixtures/docx.

The files are made with python-docx (an independent writer, not our own exporter) so the importer is tested on a file it did not write.
All text is invented sample text. Run it only to change the fixtures; the generated files are committed and the tests do not need Python.

    pip install python-docx==1.2.0
    python3 scripts/make-docx-fixtures.py
"""
import copy
import datetime
import pathlib

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.oxml import parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Pt, RGBColor

OUT = pathlib.Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "docx"
W = nsdecls("w")
FIXED = datetime.datetime(2026, 11, 30, 12, 0, 0)


def abstract_num(numbering, abstract_id, levels):
    """levels: list of (numFmt, lvlText, suff)."""
    lvls = "".join(
        f'<w:lvl w:ilvl="{i}"><w:start w:val="1"/><w:numFmt w:val="{fmt}"/><w:suff w:val="{suff}"/><w:lvlText w:val="{text}"/>'
        f'<w:lvlJc w:val="left"/><w:pPr><w:ind w:left="{480 * (i + 1)}" w:hanging="480"/></w:pPr></w:lvl>'
        for i, (fmt, text, suff) in enumerate(levels)
    )
    element = parse_xml(f'<w:abstractNum {W} w:abstractNumId="{abstract_id}"><w:multiLevelType w:val="multilevel"/>{lvls}</w:abstractNum>')
    first_num = numbering.find(qn("w:num"))
    if first_num is not None:
        first_num.addprevious(element)
    else:
        numbering.append(element)


def num(numbering, num_id, abstract_id):
    numbering.append(parse_xml(f'<w:num {W} w:numId="{num_id}"><w:abstractNumId w:val="{abstract_id}"/></w:num>'))


def numbered(paragraph, num_id, level=0):
    properties = paragraph._p.get_or_add_pPr()
    properties.append(parse_xml(f'<w:numPr {W}><w:ilvl w:val="{level}"/><w:numId w:val="{num_id}"/></w:numPr>'))
    return paragraph


def link(paragraph, text, url):
    relation = paragraph.part.relate_to(url, RT.HYPERLINK, is_external=True)
    element = parse_xml(
        f'<w:hyperlink {W} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="{relation}">'
        f'<w:r><w:rPr><w:rStyle w:val="Hyperlink"/></w:rPr><w:t>{text}</w:t></w:r></w:hyperlink>'
    )
    paragraph._p.append(element)


def core(doc, title):
    doc.core_properties.title = title
    doc.core_properties.author = "Super Editor fixtures"
    doc.core_properties.created = FIXED
    doc.core_properties.modified = FIXED
    doc.core_properties.last_modified_by = "Super Editor fixtures"


def lease():
    doc = Document()
    core(doc, "房屋租賃契約書（範例）")
    numbering = doc.part.numbering_part.element
    # 第一條 / （一） / 1.  — Taiwanese legal numbering, written by Word as automatic numbering
    abstract_num(numbering, 90, [("taiwaneseCounting", "第%1條", "space"), ("taiwaneseCounting", "（%2）", "space"), ("decimal", "%3.", "tab")])
    abstract_num(numbering, 91, [("decimal", "%1.", "tab"), ("decimal", "%2.", "tab")])
    num(numbering, 90, 90)
    num(numbering, 91, 91)

    doc.add_paragraph("房屋租賃契約書", style="Title")
    p = doc.add_paragraph()
    p.add_run("立契約書人　出租人　")
    p.add_run("王大明").bold = True
    p.add_run("（以下簡稱甲方）與承租人　")
    p.add_run("林小華").bold = True
    p.add_run("（以下簡稱乙方），茲為房屋租賃事宜，雙方同意訂立本契約，條款如下：")

    doc.add_paragraph("第一章　總則", style="Heading 1")
    clause = numbered(doc.add_paragraph("租賃標的"), 90)
    clause.runs[0].bold = True
    clause.add_run("：甲方將其所有坐落於臺北市中正區之房屋一棟（以下簡稱租賃物）出租予乙方居住使用。")
    numbered(doc.add_paragraph("租賃物之門牌、建號及面積，以建物所有權狀所載為準。"), 90, 1)
    numbered(doc.add_paragraph("乙方不得將租賃物轉租、出借或以其他方法供他人使用。"), 90, 1)
    c2 = numbered(doc.add_paragraph("租賃期間"), 90)
    c2.runs[0].bold = True
    c2.add_run("：自民國一一五年一月一日起至民國一一七年十二月三十一日止，共計三年。")
    c3 = numbered(doc.add_paragraph("租金及押金"), 90)
    c3.runs[0].bold = True
    c3.add_run("：每月租金新臺幣三萬元整，押金為二個月租金，租金明細如下表：")

    table = doc.add_table(rows=1, cols=3)
    table.style = "Table Grid"
    for cell, text in zip(table.rows[0].cells, ["期間", "月租金（新臺幣）", "備註"]):
        cell.text = text
        cell.paragraphs[0].runs[0].bold = True
    header_row = table.rows[0]._tr.get_or_add_trPr()
    header_row.append(parse_xml(f"<w:tblHeader {W}/>"))
    for period, rent, note in [("第一年", "30,000", "含管理費"), ("第二年", "31,000", ""), ("第三年", "32,000", "")]:
        cells = table.add_row().cells
        cells[0].text, cells[1].text, cells[2].text = period, rent, note
        cells[1].paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.RIGHT
    merged = table.add_row().cells
    merged[0].text = "合計"
    merged[1].merge(merged[2]).text = "93,000"
    for cell in table.rows[0].cells[1:2]:
        cell.paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.RIGHT

    c4 = numbered(doc.add_paragraph("違約處理"), 90)
    c4.runs[0].bold = True
    c4.add_run("：乙方遲付租金逾二個月，經甲方定相當期限催告仍不為給付者，甲方得終止租約，適用")
    link(c4, "民法第四百四十條", "https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=B0000001&flno=440")
    c4.add_run("之規定。")
    risk = c4.add_run("（本條為示範文字）")
    risk.font.color.rgb = RGBColor(0xC0, 0x00, 0x00)
    doc.add_comment(c4.runs[0:1], text="此處是否要補充遲延利息之約定？", author="審閱人甲", initials="甲")

    doc.add_paragraph("第二章　附則", style="Heading 1")
    doc.add_paragraph("雙方應於簽約時交付下列文件：")
    for text in ["國民身分證影本", "房屋所有權狀影本", "押金收據"]:
        numbered(doc.add_paragraph(text), 91)
    doc.add_paragraph("備註事項：", style="Normal")
    for text in ["本契約一式二份，由甲乙雙方各執一份為憑。", "本契約未盡事宜，依民法及相關法令辦理。"]:
        doc.add_paragraph(text, style="List Bullet")
    footer = doc.sections[0].footer.paragraphs[0]
    footer.text = "本契約書僅供示範，非正式法律文件"
    doc.save(OUT / "lease-zh-tw.docx")


def judgment():
    doc = Document()
    core(doc, "臺灣臺北地方法院民事判決（範例）")
    numbering = doc.part.numbering_part.element
    abstract_num(numbering, 92, [("taiwaneseCounting", "%1、", "tab"), ("taiwaneseCounting", "（%2）", "tab"), ("decimal", "%3.", "tab")])
    num(numbering, 92, 92)
    p = doc.add_paragraph("臺灣臺北地方法院民事判決", style="Title")
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    doc.add_paragraph("原　　告　　甲○○")
    doc.add_paragraph("被　　告　　乙○○")
    doc.add_paragraph("上列當事人間請求給付租金事件，本院於中華民國一一五年十一月三十日言詞辯論終結，判決如下：")
    doc.add_paragraph("主　文", style="Heading 1")
    for text in ["被告應給付原告新臺幣陸萬元，及自起訴狀繕本送達翌日起至清償日止，按週年利率百分之五計算之利息。", "訴訟費用由被告負擔。"]:
        numbered(doc.add_paragraph(text), 92)
    doc.add_paragraph("事實及理由", style="Heading 1")
    numbered(doc.add_paragraph("原告主張："), 92)
    numbered(doc.add_paragraph("兩造於一一五年一月一日簽訂房屋租賃契約，約定月租金新臺幣三萬元。"), 92, 1)
    numbered(doc.add_paragraph("被告自一一五年九月起未付租金，迄今已積欠二個月。"), 92, 1)
    numbered(doc.add_paragraph("本院之判斷："), 92)
    numbered(doc.add_paragraph("依民法第四百三十九條，承租人應於期限屆滿時支付租金。"), 92, 1)
    numbered(doc.add_paragraph("被告對上開租賃契約及積欠租金之事實不爭執。"), 92, 1)
    # Characters outside the Basic Multilingual Plane (written as surrogate pairs in UTF-16), Bopomofo and a rare name character.
    doc.add_paragraph("附記：人名用字「𠮷」、「𡌶」為擴充字集字，注音符號ㄅㄆㄇㄈ須如實保留。")
    doc.save(OUT / "judgment-zh-tw.docx")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    lease()
    judgment()
    print("wrote", sorted(path.name for path in OUT.glob("*.docx")))
