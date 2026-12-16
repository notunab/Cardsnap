export function saveToPhone(c: any) {
  const clean = (v?: string) =>
    (v || "").replace(/\r?\n/g, " ").replace(/[\\,;]/g, "\\$&");

  // A long picture line has to be split into short lines
  const data = c.photo ? `PHOTO;ENCODING=b;TYPE=JPEG:${c.photo.split(",")[1]}` : "";
  const photo = (data.match(/.{1,74}/g) || []).join("\r\n ");

  const card = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `N:;${clean(c.name)};;;`,
    `FN:${clean(c.name)}`,
    `ORG:${clean(c.company)}`,
    `TITLE:${clean(c.designation)}`,
    `TEL;TYPE=CELL:${clean(c.phone)}`,
    `EMAIL:${clean(c.email)}`,
    `ADR;TYPE=WORK:;;${clean(c.address)};;;;`,
    ...(photo ? [photo] : []),
    "END:VCARD",
  ].join("\r\n");

  const file = new Blob([card], { type: "text/vcard;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = `${c.name || "contact"}.vcf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
}