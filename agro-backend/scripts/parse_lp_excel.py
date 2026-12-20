import json
import re
import uuid
import zipfile
import xml.etree.ElementTree as ET
from collections import Counter
from decimal import Decimal, InvalidOperation
from pathlib import Path

EXCEL_PATH = Path(r"f:\Angelo Archivos\appKen\LP AGRICOLA - DICIEMBRE 2026 Almacenes.xlsx")
BACKEND_OUT = Path(r"f:\Angelo Archivos\appKen\agro-backend\prisma\lp_agricola_catalog.json")
MOBILE_OUT = Path(r"f:\Angelo Archivos\appKen\agro-mobile\src\db\lpAgricolaCatalog.json")

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}


def col_letters_to_index(col: str) -> int:
    idx = 0
    for ch in col:
        idx = idx * 26 + (ord(ch.upper()) - ord("A") + 1)
    return idx - 1


def split_ref(ref: str) -> tuple[str, int]:
    m = re.match(r"^([A-Z]+)(\d+)$", ref)
    if not m:
        return "", 0
    return m.group(1), int(m.group(2))


def load_sheet_rows(xlsx_path: Path) -> dict[int, dict[str, str]]:
    with zipfile.ZipFile(xlsx_path, "r") as zf:
        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in root.findall("m:si", NS):
                parts = [t.text or "" for t in si.findall(".//m:t", NS)]
                shared_strings.append("".join(parts))

        sheet_root = ET.fromstring(zf.read("xl/worksheets/sheet1.xml"))
        rows: dict[int, dict[str, str]] = {}

        for row_el in sheet_root.findall(".//m:sheetData/m:row", NS):
            row_num = int(row_el.attrib.get("r", "0"))
            row_map: dict[str, str] = {}
            for c_el in row_el.findall("m:c", NS):
                ref = c_el.attrib.get("r", "")
                col, _ = split_ref(ref)
                c_type = c_el.attrib.get("t", "")

                if c_type == "inlineStr":
                    val = "".join(t.text or "" for t in c_el.findall(".//m:t", NS))
                else:
                    v_el = c_el.find("m:v", NS)
                    if v_el is None or v_el.text is None:
                        val = ""
                    elif c_type == "s":
                        idx = int(v_el.text)
                        val = shared_strings[idx] if 0 <= idx < len(shared_strings) else ""
                    else:
                        val = v_el.text

                if val is not None:
                    row_map[col] = val.strip()
            if any(row_map.values()):
                rows[row_num] = row_map
        return rows


def collapse_spaces(text: str) -> str:
    return re.sub(r"\s+", " ", text.replace("\xa0", " ")).strip()


def normalize_header_key(text: str) -> str:
    # Collapse spaced section titles like "H   E   R   B   I   C   I   D   A   S"
    cleaned = collapse_spaces(text).upper()
    compact = re.sub(r"\s+", "", cleaned)
    return compact


SECTION_MAP = {
    "HERBICIDAS": "herbicida",
    "GENERICOS": "herbicida",
    "INSECTICIDAS": "insecticida",
    "FUNGICIDAS": "fungicida",
    "FIJADORES-CERAS": "coadyuvante",
    "ABONOSFOLIARESYBIOESTIMULANTES": "fertilizante",
    "NEMATICIDAS": "nematicida",
    "PLANTULASMERISTISTEMATICAS": "plantula",
    "PLANTULASMERISTEMATICAS": "plantula",
    "LINEABIOLOGICA": "biologico",
    "METALOSATOS": "metalosato",
}


def parse_decimal(raw: str) -> Decimal | None:
    if not raw:
        return None
    s = raw.replace(",", ".").replace("$", "").strip()
    if not re.match(r"^\d+(\.\d+)?$", s):
        return None
    try:
        d = Decimal(s)
        return d if d >= 0 else None
    except InvalidOperation:
        return None


def parse_presentation(
    col_e: str, col_f: str, col_g: str, category: str
) -> tuple[str, str, str] | None:
    """Returns (unit_type, size_value_str, label) or None if unparseable."""
    e = collapse_spaces(col_e)
    f = collapse_spaces(col_f)
    g = collapse_spaces(col_g)

    if category == "plantula" and not e and not f and not g:
        return ("u", "1.0000", "Plántula (1 u)")

    # Shifted columns edge case (e.g. AGROTIN: E="250", F="CC", G="+IVA")
    qty_raw = f
    unit_raw = g
    container_raw = e

    e_dec = parse_decimal(e)
    f_dec = parse_decimal(f)
    if e_dec is not None and f_dec is None and f:
        qty_raw = e
        unit_raw = f
        container_raw = ""

    qty = parse_decimal(qty_raw)
    unit_upper = re.sub(r"[^A-Z]", "", unit_raw.upper())

    if qty is None or qty <= 0:
        if category == "plantula":
            return ("u", "1.0000", "Plántula (1 u)")
        return None

    if unit_upper in ("CC", "ML"):
        unit_type = "ml"
        size_val = qty
        display_unit = "ml"
    elif unit_upper in ("LT", "L", "LTS"):
        unit_type = "ml"
        size_val = qty * Decimal("1000")
        display_unit = "LT"
    elif unit_upper in ("GL", "GAL"):
        unit_type = "ml"
        size_val = qty * Decimal("3785")
        display_unit = "GL"
    elif unit_upper in ("GR", "G", "GRS"):
        unit_type = "g"
        size_val = qty
        display_unit = "g"
    elif unit_upper in ("KG", "KL", "KGS"):
        unit_type = "g"
        size_val = qty * Decimal("1000")
        display_unit = "KG"
    else:
        return None

    qty_str = f"{qty.normalize():f}"
    if "." in qty_str:
        qty_str = qty_str.rstrip("0").rstrip(".")

    label_prefix = ""
    if container_raw:
        token = container_raw.upper()
        if "ENVA" in token or "EMVA" in token or "ENV" in token:
            label_prefix = "Envase"
        elif "CANE" in token:
            label_prefix = "Caneca"
        elif "TAMB" in token:
            label_prefix = "Tambor"
        elif "TANQ" in token:
            label_prefix = "Tanque"
        elif "FUND" in token:
            label_prefix = "Funda"
        elif "SACO" in token or token == "SAC":
            label_prefix = "Saco"
        elif "FRAS" in token:
            label_prefix = "Frasco"
        elif "SOBR" in token:
            label_prefix = "Sobre"
        elif "CAJA" in token:
            label_prefix = "Caja"
        elif "LATA" in token:
            label_prefix = "Lata"

    if label_prefix:
        label = f"{label_prefix} {qty_str} {display_unit}"
    else:
        label = f"{qty_str} {display_unit}"

    return (unit_type, f"{size_val:.4f}", label)


def det_uuid(namespace_key: str) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_DNS, namespace_key))


def main() -> None:
    rows = load_sheet_rows(EXCEL_PATH)
    current_category = "otro"
    current_product: dict | None = None
    products: list[dict] = []
    products_by_key: dict[str, dict] = {}
    seen_variant_ids: set[str] = set()
    skipped_rows: list[tuple[int, str]] = []

    for row_num in sorted(rows.keys()):
        if row_num <= 5:
            continue
        r = rows[row_num]
        col_b = collapse_spaces(r.get("B", ""))
        col_c = collapse_spaces(r.get("C", ""))
        col_d = collapse_spaces(r.get("D", ""))
        col_e = collapse_spaces(r.get("E", ""))
        col_f = collapse_spaces(r.get("F", ""))
        col_g = collapse_spaces(r.get("G", ""))
        col_h = collapse_spaces(r.get("H", ""))
        col_i = collapse_spaces(r.get("I", ""))

        # Skip footnote
        if "PRODUCTOS BAYER SOLO APLICA" in col_b.upper() or "PRODUCTOS BAYER SOLO APLICA" in col_c.upper():
            continue

        # Check section headers
        if not col_b and col_c:
            header_key = normalize_header_key(col_c)
            if header_key in SECTION_MAP:
                current_category = SECTION_MAP[header_key]
                current_product = None
                continue
            # Continuation note row like "Felibac 100cc + Surlac 200cc"
            if current_product is not None and not col_e and not col_f and not col_g:
                extra = " · ".join(x for x in [col_c, col_d] if x)
                if extra:
                    prev = current_product["recommendedDose"]
                    current_product["recommendedDose"] = f"{prev} | {extra}" if prev else extra
                continue

        # Continuation dose row with empty B and C
        if not col_b and not col_c and col_d and not col_e and not col_f and not col_g:
            if current_product is not None:
                prev = current_product["recommendedDose"]
                current_product["recommendedDose"] = f"{prev} | {col_d}" if prev else col_d
            continue

        sku = col_b if re.match(r"^\d{5,}$", col_b) else ""
        is_arrow_note = col_c.startswith("==>")

        if col_c and not is_arrow_note and (sku or col_e or col_f or col_h):
            prod_name = col_c
            # Keep category clean for deduplication
            prod_key = f"{current_category}:{re.sub(r'[^a-z0-9]+', '-', prod_name.lower()).strip('-')}"
            if prod_key in products_by_key:
                current_product = products_by_key[prod_key]
            else:
                prod_id = det_uuid(f"agro-lp-product:{prod_key}")
                current_product = {
                    "id": prod_id,
                    "name": prod_name,
                    "category": current_category,
                    "unitType": "u" if current_category == "plantula" else "ml",
                    "activeIngredient": col_d if col_d else None,
                    "recommendedDose": None,
                    "variants": [],
                }
                products.append(current_product)
                products_by_key[prod_key] = current_product
        elif current_product is not None and col_d:
            # Second row of product often holds crop/dose recommendation
            prev = current_product["recommendedDose"]
            if col_d != current_product["activeIngredient"]:
                current_product["recommendedDose"] = f"{prev} | {col_d}" if prev else col_d

        # Parse variant if we have a product and either presentation info or SKU
        if current_product is not None and (sku or col_e or col_f or col_g or col_h or col_i):
            pres = parse_presentation(col_e, col_f, col_g, current_category)
            if pres is None:
                if col_c or sku:
                    skipped_rows.append((row_num, f"{col_b} | {col_c} | {col_e} {col_f} {col_g}"))
                continue

            unit_type, size_val, label = pres
            pvp_dec = parse_decimal(col_h)
            net_dec = parse_decimal(col_i)
            pvp_str = f"{pvp_dec:.2f}" if pvp_dec is not None else None
            net_str = f"{net_dec:.2f}" if net_dec is not None else None
            ref_str = pvp_str if pvp_str is not None else net_str

            v_key = f"agro-lp-variant:{sku}" if sku else f"agro-lp-variant:{current_product['id']}:{unit_type}:{size_val}:{label}"
            variant_id = det_uuid(v_key)
            if variant_id in seen_variant_ids:
                variant_id = det_uuid(f"{v_key}:row-{row_num}")
            seen_variant_ids.add(variant_id)

            current_product["variants"].append(
                {
                    "id": variant_id,
                    "sku": sku or None,
                    "label": label,
                    "unitType": unit_type,
                    "sizeValue": size_val,
                    "pvpPrice": pvp_str,
                    "netPrice": net_str,
                    "referencePrice": ref_str,
                }
            )

    # Filter out any product without variants & normalize product unitType to first variant's unitType
    final_products = []
    for p in products:
        if not p["variants"]:
            continue
        p["unitType"] = p["variants"][0]["unitType"]
        final_products.append(p)

    # Write outputs
    BACKEND_OUT.parent.mkdir(parents=True, exist_ok=True)
    MOBILE_OUT.parent.mkdir(parents=True, exist_ok=True)

    payload = json.dumps(final_products, ensure_ascii=False, indent=2)
    BACKEND_OUT.write_text(payload, encoding="utf-8")
    MOBILE_OUT.write_text(payload, encoding="utf-8")

    total_variants = sum(len(p["variants"]) for p in final_products)
    by_cat = Counter(p["category"] for p in final_products)
    by_unit = Counter(v["unitType"] for p in final_products for v in p["variants"])

    print(f"Products: {len(final_products)}")
    print(f"Variants: {total_variants}")
    print(f"By category: {dict(by_cat)}")
    print(f"Variants by unit: {dict(by_unit)}")
    print(f"Skipped rows ({len(skipped_rows)}): {skipped_rows[:10]}")


if __name__ == "__main__":
    main()
