import { BlobWriter, TextReader, ZipWriter } from '@zip.js/zip.js'

export async function zip(files: Record<string, string>): Promise<Blob> {
  const writer = new ZipWriter(new BlobWriter('application/epub+zip'))
  for (const [name, content] of Object.entries(files)) await writer.add(name, new TextReader(content))
  return writer.close()
}

const container = `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`

const xhtml = (head: string, body: string) => `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>T</title>${head}</head><body>${body}</body></html>`

export const epub3 = {
  mimetype: 'application/epub+zip',
  'META-INF/container.xml': container,
  'OEBPS/content.opf': `<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="uid">urn:uuid:1234</dc:identifier><dc:title>Test &amp; Book</dc:title>
<dc:creator id="a">Ann Author</dc:creator><dc:creator id="b">Ted Translator</dc:creator>
<meta refines="#b" property="role">trl</meta><dc:language>en</dc:language>
<dc:description>&lt;p&gt;Hello&lt;/p&gt;&lt;p&gt;World&lt;/p&gt;</dc:description>
</metadata>
<manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="c1" href="text/chapter%201.xhtml" media-type="application/xhtml+xml"/>
<item id="c2" href="text/c2.xhtml" media-type="application/xhtml+xml"/>
<item id="css" href="style/main.css" media-type="text/css"/>
<item id="pic" href="img/pic.png" media-type="image/png" properties="cover-image"/>
</manifest>
<spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>`,
  'OEBPS/nav.xhtml': xhtml(
    '',
    `<nav epub:type="landmarks"><ol><li><a href="x">No</a></li></ol></nav>
<nav epub:type="toc"><ol><li><a href="text/chapter%201.xhtml">One</a></li>
<li><span>Part</span><ol><li><a href="text/c2.xhtml#s2">Two</a></li></ol></li></ol></nav>`,
  ),
  'OEBPS/text/chapter 1.xhtml': xhtml(
    '<link rel="stylesheet" href="../style/main.css"/><script>alert(1)</script>',
    `<h1>Chapter&nbsp;One</h1><a id="empty"/><p onclick="evil()">It was a <b>dark</b> night. Rain fell.</p>
<p><img src="../img/pic.png" alt=""/><a href="c2.xhtml#n1" epub:type="noteref">1</a><a href="javascript:evil()">x</a></p>`,
  ),
  'OEBPS/text/c2.xhtml': xhtml(
    '',
    `<h2 id="s2">Two</h2><p>Dark again.</p><aside id="n1" epub:type="footnote"><p>A small note.</p></aside>`,
  ),
  'OEBPS/style/main.css': `@import "more.css"; p { font-size: 16px; background: url(../img/pic.png) }`,
  'OEBPS/style/more.css': `h1 { font-size: 18pt; height: 50vh }`,
  'OEBPS/img/pic.png': 'fake',
}

export const epub2 = {
  'META-INF/container.xml': container,
  'OEBPS/content.opf': `<package xmlns="http://www.idpf.org/2007/opf" version="2.0" xmlns:opf="http://www.idpf.org/2007/opf">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Old</dc:title><dc:creator opf:role="aut">Bob</dc:creator>
<meta name="cover" content="cov"/></metadata>
<manifest><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
<item id="cov" href="c.jpg" media-type="image/jpeg"/><item id="t" href="t.html" media-type="application/xhtml+xml"/></manifest>
<spine toc="ncx"><itemref idref="t"/><itemref idref="missing"/></spine></package>`,
  'OEBPS/toc.ncx': `<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/"><navMap><navPoint id="a"><navLabel><text>Start</text></navLabel>
<content src="t.html#top"/><navPoint id="b"><navLabel><text>Inner</text></navLabel><content src="t.html#in"/></navPoint></navPoint></navMap></ncx>`,
  'OEBPS/c.jpg': 'fake',
  'OEBPS/t.html': `<html><body><p id=top>Broken <br> markup<p id=in>Second</body></html>`,
}
