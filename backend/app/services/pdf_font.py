"""Embed an installed TrueType font for portable, searchable Unicode PDF text."""
import os
import struct
from pathlib import Path

ASSETS_DIR = Path(__file__).resolve().parents[1] / "assets"


def _load_ttf(path: str | Path) -> "TrueType | None":
    if path and Path(path).is_file():
        return TrueType(Path(path).read_bytes())
    return None


def load_font():
    paths = [
        os.environ.get("BRIEFREADY_PDF_FONT", ""),
        ASSETS_DIR / "DejaVuSans.ttf",
        "C:/Windows/Fonts/arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf",
    ]
    for path in paths:
        loaded = _load_ttf(path)
        if loaded is not None:
            return loaded
    return None


def load_bold_font():
    paths = [
        os.environ.get("BRIEFREADY_PDF_BOLD_FONT", ""),
        ASSETS_DIR / "DejaVuSans-Bold.ttf",
        "C:/Windows/Fonts/arialbd.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation2/LiberationSans-Bold.ttf",
    ]
    for path in paths:
        loaded = _load_ttf(path)
        if loaded is not None:
            return loaded
    return None


class TrueType:
    def __init__(self, data):
        self.data = data
        self.tables = {}
        for i in range(self.u16(4)):
            start = 12 + i * 16
            tag = data[start:start+4].decode('ascii')
            self.tables[tag] = self.u32(start+8)
        self.units = self.u16(self.tables['head']+18)
        self.metrics = self.u16(self.tables['hhea']+34)
        cmap = self.tables['cmap']
        candidates = []
        for i in range(self.u16(cmap+2)):
            offset = cmap + self.u32(cmap+4+i*8+4)
            fmt = self.u16(offset)
            if fmt in (4,12): candidates.append((fmt,offset))
        self.format, self.cmap = max(candidates)
    def u16(self, offset): return struct.unpack_from('>H', self.data, offset)[0]
    def u32(self, offset): return struct.unpack_from('>I', self.data, offset)[0]
    def glyph(self, code):
        c = self.cmap
        if self.format == 12:
            for i in range(self.u32(c+12)):
                start,end,glyph = struct.unpack_from('>III', self.data, c+16+i*12)
                if start <= code <= end: return glyph+code-start
            return 0
        count = self.u16(c+6)//2
        for i in range(count):
            end = self.u16(c+14+i*2)
            start = self.u16(c+16+count*2+i*2)
            if start <= code <= end:
                delta = self.u16(c+16+count*4+i*2)
                pos = c+16+count*6+i*2
                offset = self.u16(pos)
                if not offset: return (code+delta)&65535
                gid = self.u16(pos+offset+(code-start)*2)
                return (gid+delta)&65535 if gid else 0
        return 0
    def width(self, char):
        glyph = min(self.glyph(ord(char)), self.metrics-1)
        return self.u16(self.tables['hmtx']+glyph*4)*1000/self.units
    def pdf_objects(self, chars, first, name="BriefReadySans"):
        import zlib
        codes = {char:i+1 for i,char in enumerate(sorted(chars))}
        def stream(data):
            packed=zlib.compress(data)
            return f'<< /Length {len(packed)} /Filter /FlateDecode >>\nstream\n'.encode()+packed+b'\nendstream'
        widths=' '.join(str(round(self.width(c))) for c in sorted(chars))
        gids=b'\0\0'+b''.join(struct.pack('>H', self.glyph(ord(c))) for c in sorted(chars))
        mappings=[f'<{code:04X}> <{char.encode("utf-16-be").hex().upper()}>' for char,code in codes.items()]
        chunks=[]
        for i in range(0,len(mappings),100):
            chunk=mappings[i:i+100]; chunks.append(f'{len(chunk)} beginbfchar\n'+ '\n'.join(chunk)+'\nendbfchar')
        cmap=('/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /'+name+'Unicode def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n'+'\n'.join(chunks)+'\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend').encode()
        objects=[
            f'<< /Type /Font /Subtype /Type0 /BaseFont /{name} /Encoding /Identity-H /DescendantFonts [{first+1} 0 R] /ToUnicode {first+5} 0 R >>'.encode(),
            f'<< /Type /Font /Subtype /CIDFontType2 /BaseFont /{name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor {first+2} 0 R /W [1 [{widths}]] /CIDToGIDMap {first+4} 0 R >>'.encode(),
            f'<< /Type /FontDescriptor /FontName /{name} /Flags 32 /FontBBox [-1100 -500 2200 1500] /ItalicAngle 0 /Ascent 1000 /Descent -250 /CapHeight 750 /StemV 80 /FontFile2 {first+3} 0 R >>'.encode(),
            stream(self.data), stream(gids), stream(cmap)]
        return objects, codes
