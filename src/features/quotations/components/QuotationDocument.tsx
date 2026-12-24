/**
 * The quotation as a PDF: cover summary, a page per function with its items by category, a picture collection,
 * and a closing page with payment details and terms. Written once and used unchanged by the back office and the
 * storefront (the two copies of this file are identical): it knows nothing of either app, only of the plain
 * QuotationDoc each one fills in.
 */
import { Fragment } from "react";
import { Circle, Document, Font, Image, Page, Path, Rect, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";

// Noto Sans carries the rupee sign; Playfair Display is the heading face.
Font.register({
  family: "Noto Sans",
  fonts: [
    { src: "/fonts/NotoSans-Regular.ttf" },
    { src: "/fonts/NotoSans-SemiBold.ttf", fontWeight: 600 },
    { src: "/fonts/NotoSans-Bold.ttf", fontWeight: 700 },
  ],
});
Font.register({ family: "Playfair Display", src: "/fonts/PlayfairDisplay-Bold.woff", fontWeight: 700 });
// Words stay whole, except a very long one (an email address, a UPI id, a web address), which may break so it can never
// run past the edge of its box.
Font.registerHyphenationCallback((word) => (word.length > 18 ? (word.match(/.{1,10}/g) ?? [word]) : [word]));

/** "https://www.example.com/page" -> "www.example.com" */
export const hostOf = (url: string) => url.replace(/^https?:\/\//, "").split(/[/?#]/)[0];

export type DocTheme = "light" | "dark";

/** What a line's quantity counts, as the document prints it. */
const UNIT = { Qty: "Nos.", RFt: "Running ft", SqFt: "Sq ft" } as const;
const unitOf = (line: { rateType: "Qty" | "RFt" | "SqFt" | null; contents?: string | null }) =>
  line.contents ? "Sets" : UNIT[line.rateType ?? "Qty"];
/** What the rate is per, for a line charged by length or area; a rate per piece needs no note. */
const RATE_PER = { RFt: "/ ft / day", SqFt: "/ sq ft / day" } as const;

export interface DocLine {
  name: string;
  variant: string | null;
  /** What the line is for, as the vendor wrote it; null when none. */
  remark?: string | null;
  /** For a Mini Bundle's one row, what its sets hold; its quantity is then the number of sets. */
  contents?: string | null;
  /** The part of the event the line is for ("Entry Gate"); null when none. */
  section?: string | null;
  /** A paintable line's colour, repaint charge and waiver, in words. */
  paint?: string | null;
  quantity: number;
  /** What `quantity` counts: pieces, running feet or square feet. Null is read as pieces. */
  rateType: "Qty" | "RFt" | "SqFt" | null;
  days: number;
  rate: number;
  amount: number;
  /** "Furniture", "Props" ...; "Items" for a quotation written before lines carried one. */
  category: string;
  /** A key of `QuotationDoc.images`; null when the line has no picture. */
  image: string | null;
}

export interface DocFunction {
  name: string;
  /** yyyy-MM-dd */
  date: string | null;
  /** HH:mm */
  startTime: string | null;
  venue: string | null;
  lines: DocLine[];
}

export interface DocCompany {
  name: string;
  address: string | null;
  gstin: string | null;
  pan: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  bankName: string | null;
  bankAccount: string | null;
  bankIfsc: string | null;
  upiId: string | null;
  /** Data URLs, already loaded; null when the company has none or it could not be fetched. */
  logo: string | null;
}

export interface QuotationDoc {
  number: string;
  /** yyyy-MM-dd */
  issuedOn: string | null;
  validUntil: string | null;
  status: string;
  statusNote: string;
  customerName: string;
  customerEmail: string | null;
  /** Shown as the contact when there is no email. */
  customerPhone: string | null;
  /** yyyy-MM-dd */
  eventDate: string | null;
  venue: string | null;
  functions: DocFunction[];
  subtotal: number | null;
  bundleDiscounts: { label: string; amount: number }[];
  discount: number;
  /** "Discount (10%)" for a percentage discount, "Discount" for a flat one. */
  discountLabel?: string;
  /** Repaint charges together: on top of the items and never discounted. GST is charged on them unless `chargesTaxed` is false. */
  repaint?: number;
  /** GST was charged on the repaint, delivery, transportation and installation too; false on a quotation made before that. */
  chargesTaxed?: boolean;
  /** What made the total a whole rupee, already inside it; may be negative. */
  roundOff?: number;
  taxable: number | null;
  taxes: { label: string; amount: number }[];
  delivery: number;
  transportation: number;
  installation: number;
  total: number;
  deposit: { label: string; amount: number };
  policies: string[];
  /** The full text of each policy the quotation was sent with, printed on the last pages. */
  policyTexts: { title: string; version: number; body: string }[];
  company: DocCompany;
  /** Pictures as data URLs, by the key a line names. */
  images: Record<string, string>;
  /** How many pictures on record could not be loaded (their items show as tiles without a picture). */
  picturesMissing: number;
  /** QR codes as data URLs. */
  qr: { upi: string | null; whatsapp: string | null };
}

const PALETTES = {
  light: {
    page: "#fbf8f2",
    card: "#ffffff",
    text: "#1c1812",
    muted: "#6e6657",
    gold: "#a8741f",
    soft: "#f4ead4",
    border: "#e8dcc3",
  },
  dark: {
    page: "#14110c",
    card: "#1c1813",
    text: "#f1ece2",
    muted: "#a89f8e",
    gold: "#d4af37",
    soft: "#2a2416",
    border: "#352f23",
  },
};
export const HEAD = "#0c0b09";
export const HEAD_GOLD = "#d6b25e";
export const HEAD_TEXT = "#f4ead2";

// ---- formatting ----------------------------------------------------------------------------

export const number = (value: number, digits = 2) =>
  value.toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const rupees = (value: number) => `₹ ${number(value)}`;

function parse(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const date = new Date(`${iso.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function longDate(iso: string | null | undefined): string | null {
  const d = parse(iso);
  return d ? `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}` : null;
}
export function shortDate(iso: string | null | undefined): string | null {
  const d = parse(iso);
  return d ? `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getFullYear()}` : null;
}
function clock(time: string | null): string | null {
  if (!time) return null;
  const [h, m] = time.split(":").map(Number);
  if (!Number.isFinite(h)) return null;
  return `${String(h % 12 || 12).padStart(2, "0")}:${String(m || 0).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
export function dateRange(dates: string[]): string | null {
  const sorted = [...new Set(dates)].sort();
  if (sorted.length === 0) return null;
  const first = parse(sorted[0])!;
  const last = parse(sorted[sorted.length - 1])!;
  if (sorted.length === 1) return longDate(sorted[0]);
  return first.getMonth() === last.getMonth() && first.getFullYear() === last.getFullYear()
    ? `${first.getDate()} – ${last.getDate()} ${MONTHS[last.getMonth()]} ${last.getFullYear()}`
    : `${longDate(sorted[0])} – ${longDate(sorted[sorted.length - 1])}`;
}

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
function below1000(n: number): string {
  const parts: string[] = [];
  if (n >= 100) {
    parts.push(`${ONES[Math.floor(n / 100)]} Hundred`);
    n %= 100;
  }
  if (n >= 20) {
    parts.push(TENS[Math.floor(n / 10)] + (n % 10 ? ` ${ONES[n % 10]}` : ""));
  } else if (n > 0) {
    parts.push(ONES[n]);
  }
  return parts.join(" ");
}
/** "Rupees Five Lakh Fifty Six Thousand Nine Hundred Sixty Only", in the Indian system. */
export function amountInWords(amount: number): string {
  const rupeesPart = Math.floor(Math.round(amount * 100) / 100);
  const paise = Math.round((amount - rupeesPart) * 100);
  const units: [number, string][] = [[10000000, "Crore"], [100000, "Lakh"], [1000, "Thousand"]];
  let rest = rupeesPart;
  const words: string[] = [];
  for (const [size, name] of units) {
    if (rest >= size) {
      words.push(`${below1000(Math.floor(rest / size))} ${name}`);
      rest %= size;
    }
  }
  if (rest > 0) words.push(below1000(rest));
  const main = words.length ? words.join(" ") : "Zero";
  return `Rupees ${main}${paise ? ` and ${below1000(paise)} Paise` : ""} Only`;
}

// ---- icons ---------------------------------------------------------------------------------

export type IconName = "user" | "calendar" | "pin" | "phone" | "mail" | "globe" | "clock" | "doc";
export function Icon({ name, color, size = 14 }: { name: IconName; color: string; size?: number }) {
  const p = { stroke: color, strokeWidth: 1.8, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === "user" ? (
        <>
          <Path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" {...p} />
          <Circle cx={12} cy={7} r={4} {...p} />
        </>
      ) : null}
      {name === "calendar" ? (
        <>
          <Rect x={3} y={4} width={18} height={18} rx={2} {...p} />
          <Path d="M16 2v4M8 2v4M3 10h18" {...p} />
        </>
      ) : null}
      {name === "pin" ? (
        <>
          <Path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" {...p} />
          <Circle cx={12} cy={10} r={3} {...p} />
        </>
      ) : null}
      {name === "phone" ? (
        <Path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" {...p} />
      ) : null}
      {name === "mail" ? (
        <>
          <Rect x={2} y={4} width={20} height={16} rx={2} {...p} />
          <Path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" {...p} />
        </>
      ) : null}
      {name === "globe" ? (
        <>
          <Circle cx={12} cy={12} r={10} {...p} />
          <Path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" {...p} />
        </>
      ) : null}
      {name === "clock" ? (
        <>
          <Circle cx={12} cy={12} r={10} {...p} />
          <Path d="M12 6v6l4 2" {...p} />
        </>
      ) : null}
      {name === "doc" ? (
        <>
          <Path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" {...p} />
          <Path d="M14 2v6h6M8 13h8M8 17h8" {...p} />
        </>
      ) : null}
    </Svg>
  );
}

// ---- styles --------------------------------------------------------------------------------

export function make(theme: DocTheme) {
  const c = PALETTES[theme];
  return {
    c,
    s: StyleSheet.create({
      page: { backgroundColor: c.page, color: c.text, fontFamily: "Noto Sans", fontSize: 9, paddingBottom: 62 },
      // header
      head: { backgroundColor: HEAD, flexDirection: "row", alignItems: "center", paddingHorizontal: 28, paddingVertical: 14, borderBottomWidth: 2, borderBottomColor: HEAD_GOLD },
      headBrand: { width: 150, alignItems: "center" },
      headLogo: { width: 140, height: 29, objectFit: "contain" },
      wordmark: { fontFamily: "Playfair Display", fontWeight: 700, color: HEAD_GOLD, fontSize: 15, letterSpacing: 3, textAlign: "center" },
      tagline: { color: HEAD_TEXT, fontSize: 5.5, letterSpacing: 1.6, marginTop: 3, textAlign: "center" },
      divider: { width: 1, alignSelf: "stretch", backgroundColor: HEAD_GOLD, opacity: 0.55, marginHorizontal: 14 },
      headMid: { flex: 1, alignItems: "center" },
      headTitle: { fontFamily: "Playfair Display", fontWeight: 700, color: HEAD_GOLD, fontSize: 13, textAlign: "center", letterSpacing: 0.6 },
      headTitleBig: { fontFamily: "Playfair Display", fontWeight: 700, color: HEAD_GOLD, fontSize: 22, textAlign: "center", letterSpacing: 1 },
      headSub: { color: HEAD_TEXT, fontSize: 8, marginTop: 6, textAlign: "center" },
      orn: { width: 90, height: 1, backgroundColor: HEAD_GOLD, opacity: 0.6, marginTop: 6 },
      headMeta: { width: 168 },
      metaRow: { flexDirection: "row", alignItems: "flex-start", marginBottom: 5 },
      metaIcon: { width: 18, paddingTop: 1 },
      metaLabel: { color: HEAD_GOLD, fontSize: 6.5, letterSpacing: 0.8 },
      metaValue: { color: HEAD_TEXT, fontSize: 8.5, marginTop: 1 },
      pageNo: { color: HEAD_GOLD, fontSize: 8, textAlign: "right", marginBottom: 6 },
      // body
      body: { paddingHorizontal: 28 },
      strip: { flexDirection: "row", paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.border },
      stripCell: { flexGrow: 1, flexShrink: 1, flexBasis: "auto", minWidth: 0, flexDirection: "row", alignItems: "center", paddingLeft: 10, borderRightWidth: 1, borderRightColor: c.border },
      stripLast: { borderRightWidth: 0 },
      stripIcon: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: c.gold, alignItems: "center", justifyContent: "center", marginRight: 7 },
      stripLabel: { fontSize: 6.5, color: c.gold, letterSpacing: 0.8 },
      stripValue: { fontSize: 8.5, fontWeight: 600, marginTop: 1 },
      sectionTitle: { fontFamily: "Playfair Display", fontWeight: 700, color: c.gold, fontSize: 12, marginTop: 14, marginBottom: 7, letterSpacing: 0.6 },
      // tables
      table: { borderWidth: 1, borderColor: c.border, backgroundColor: c.card },
      thead: { flexDirection: "row", backgroundColor: HEAD, paddingVertical: 6, paddingHorizontal: 8 },
      th: { color: "#ffffff", fontSize: 7, fontWeight: 600, letterSpacing: 0.4, textAlign: "center" },
      // A detail table draws its own sides row by row, so that its total can leave the table border behind.
      side: { borderLeftWidth: 1, borderRightWidth: 1, borderLeftColor: c.border, borderRightColor: c.border, backgroundColor: c.card },
      tr: { flexDirection: "row", paddingVertical: 6, paddingHorizontal: 8, borderTopWidth: 1, borderTopColor: c.border, alignItems: "center" },
      trTotal: { backgroundColor: c.soft },
      cellCenter: { textAlign: "center" },
      cellRight: { textAlign: "right" },
      gold: { color: c.gold, fontWeight: 700 },
      // summary rows
      row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3.5 },
      muted: { color: c.muted },
      // grand total
      grandBox: { backgroundColor: HEAD, borderRadius: 4, borderWidth: 1, borderColor: HEAD_GOLD, paddingVertical: 14, paddingHorizontal: 16, alignItems: "center" },
      grandLabel: { color: HEAD_GOLD, fontFamily: "Playfair Display", fontWeight: 700, fontSize: 10, letterSpacing: 1 },
      grandValue: { color: HEAD_GOLD, fontWeight: 700, fontSize: 24, marginTop: 5 },
      grandWordsLabel: { color: HEAD_GOLD, fontSize: 7.5, marginTop: 8, alignSelf: "flex-start" },
      grandWords: { color: HEAD_TEXT, fontSize: 8.5, marginTop: 2, alignSelf: "flex-start", lineHeight: 1.3 },
      // function detail
      fnHead: { flexDirection: "row", alignItems: "center", marginBottom: 12 },
      fnBadge: { width: 38, height: 38, borderRadius: 19, borderWidth: 1.2, borderColor: c.gold, alignItems: "center", justifyContent: "center", marginRight: 10 },
      fnTitle: { fontFamily: "Playfair Display", fontWeight: 700, color: c.gold, fontSize: 20 },
      fnLine: { fontSize: 9, fontWeight: 600, marginTop: 2 },
      catRow: { flexDirection: "row", alignItems: "center", marginTop: 12, marginBottom: 6 },
      catBadge: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: c.gold, alignItems: "center", justifyContent: "center", marginRight: 8 },
      catTitle: { color: c.gold, fontWeight: 700, fontSize: 10.5, letterSpacing: 0.5 },
      fnTotal: { flexDirection: "row", marginTop: 14, borderWidth: 1, borderColor: c.gold, borderRadius: 3, overflow: "hidden" },
      fnTotalLabel: { flex: 1, backgroundColor: c.soft, paddingVertical: 9, paddingHorizontal: 12, fontFamily: "Playfair Display", fontWeight: 700, color: c.gold, fontSize: 12 },
      fnTotalValue: { width: 190, backgroundColor: c.gold, paddingVertical: 9, textAlign: "center", color: "#ffffff", fontWeight: 700, fontSize: 14 },
      // collection
      catRule: { flexDirection: "row", alignItems: "center", marginTop: 8, marginBottom: 8 },
      catRuleLine: { flex: 1, height: 1, backgroundColor: c.gold, opacity: 0.5 },
      catRuleText: { color: c.gold, fontSize: 8.5, fontWeight: 600, letterSpacing: 1, marginHorizontal: 10 },
      // Each tile keeps its own height: one with no picture is not stretched to the pictured tile beside it.
      grid: { flexDirection: "row", flexWrap: "wrap", gap: 10, alignItems: "flex-start" },
      tile: { width: 169, borderWidth: 1, borderColor: c.border, backgroundColor: c.card, borderRadius: 3, overflow: "hidden" },
      tileImg: { width: "100%", height: 112, objectFit: "cover" },
      tileCode: { position: "absolute", top: 5, left: 5, backgroundColor: "#ffffff", color: "#1c1812", fontSize: 7, fontWeight: 700, paddingHorizontal: 4, paddingVertical: 1.5, borderRadius: 2 },
      tileFoot: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 6, paddingHorizontal: 8 },
      note: { marginTop: 12, borderWidth: 1, borderColor: c.border, paddingVertical: 6, paddingHorizontal: 10, color: c.muted, fontSize: 8 },
      // terms
      pair: { flexDirection: "row", gap: 14 },
      panel: { flex: 1, borderWidth: 1, borderColor: c.border, backgroundColor: c.card },
      panelHead: { backgroundColor: HEAD, color: "#ffffff", textAlign: "center", paddingVertical: 7, fontSize: 9, fontWeight: 600, letterSpacing: 0.6 },
      panelBody: { padding: 8 },
      termCols: { flexDirection: "row", gap: 18 },
      term: { flexDirection: "row", paddingVertical: 3, borderBottomWidth: 1, borderBottomColor: c.border },
      termDot: { width: 18, height: 18, borderRadius: 9, backgroundColor: HEAD, marginRight: 8, alignItems: "center", justifyContent: "center" },
      termDotCore: { width: 6, height: 6, borderRadius: 3, backgroundColor: HEAD_GOLD },
      termTitle: { color: c.gold, fontWeight: 700, fontSize: 8.5, letterSpacing: 0.4 },
      termText: { color: c.text, fontSize: 8, marginTop: 1.5, lineHeight: 1.3 },
      notes: { marginTop: 6, backgroundColor: c.soft, borderWidth: 1, borderColor: c.border, padding: 7, flexDirection: "row", gap: 14 },
      confirm: { marginTop: 6, flexDirection: "row", borderWidth: 1, borderColor: c.border, backgroundColor: c.card },
      // footer
      foot: { position: "absolute", bottom: 0, left: 0, right: 0, backgroundColor: HEAD, borderTopWidth: 2, borderTopColor: HEAD_GOLD, flexDirection: "row", alignItems: "center", paddingHorizontal: 28, paddingVertical: 10 },
      // Each contact takes the width its text needs (an email is never cut short or drawn over its neighbour), so it is
      // the name that gives way: it takes what the contacts leave and wraps onto a second line when it is long.
      footBrand: { flex: 1, minWidth: 0, marginRight: 16 },
      footContacts: { flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 14 },
      footCol: { flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 0 },
      footText: { color: HEAD_TEXT, fontSize: 7.5 },
    }),
  };
}

export type Styles = ReturnType<typeof make>["s"];

// ---- pieces --------------------------------------------------------------------------------

function Brand({ s, company, small }: { s: Styles; company: DocCompany; small?: boolean }) {
  // In the footer the mark sits beside the name, in the header it sits above it (see Header).
  // The logo is the wide TENTVAALE wordmark, which already carries the name, so no name text goes beside it.
  return company.logo ? (
    // eslint-disable-next-line jsx-a11y/alt-text -- a PDF image has no alt text
    <Image src={company.logo} style={small ? { width: 96, height: 20, objectFit: "contain" } : s.headLogo} />
  ) : (
    <View>
      <Text style={[s.wordmark, small ? { fontSize: 11, textAlign: "left" } : {}]}>{company.name.toUpperCase()}</Text>
      <Text style={[s.tagline, small ? { textAlign: "left" } : {}]}>EXPERIENCES, ELEVATED.</Text>
    </View>
  );
}

export function Header({
  s,
  doc,
  title,
  subtitle,
  big,
  meta,
}: {
  s: Styles;
  doc: { company: DocCompany };
  title: string;
  subtitle?: string;
  big?: boolean;
  meta: { icon: IconName; label: string; value: string }[];
}) {
  return (
    <View fixed style={{ marginBottom: 16 }}>
      <View style={s.head}>
        <View style={s.headBrand}>
          <Brand s={s} company={doc.company} />
        </View>
        <View style={s.divider} />
        <View style={s.headMid}>
          <Text style={big ? s.headTitleBig : s.headTitle}>{title}</Text>
          <View style={s.orn} />
          {subtitle ? <Text style={s.headSub}>{subtitle}</Text> : null}
        </View>
        <View style={s.divider} />
        <View style={s.headMeta}>
          <Text style={s.pageNo} render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
          {meta.map((m) => (
            <View style={s.metaRow} key={m.label}>
              <View style={s.metaIcon}>
                <Icon name={m.icon} color={HEAD_GOLD} size={12} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.metaLabel}>{m.label}</Text>
                <Text style={s.metaValue}>{m.value}</Text>
              </View>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

export function Footer({ s, company }: { s: Styles; company: DocCompany }) {
  return (
    <View style={s.foot} fixed>
      <View style={s.footBrand}>
        <Brand s={s} company={company} small />
      </View>
      <View style={s.footContacts}>
      {company.phone ? (
        <View style={s.footCol}>
          <Icon name="phone" color={HEAD_GOLD} size={11} />
          <Text style={s.footText}>{company.phone}</Text>
        </View>
      ) : null}
      {company.email ? (
        <View style={s.footCol}>
          <Icon name="mail" color={HEAD_GOLD} size={11} />
          <Text style={s.footText}>{company.email}</Text>
        </View>
      ) : null}
      {company.website ? (
        <View style={s.footCol}>
          <Icon name="globe" color={HEAD_GOLD} size={11} />
          <Text style={s.footText}>{hostOf(company.website)}</Text>
        </View>
      ) : null}
      </View>
    </View>
  );
}

function Row({ s, label, value, bold }: { s: Styles; label: string; value: string; bold?: boolean }) {
  return (
    <View style={s.row}>
      <Text style={bold ? { fontWeight: 600 } : s.muted}>{label}</Text>
      <Text style={bold ? { fontWeight: 600 } : undefined}>{value}</Text>
    </View>
  );
}

const STATIC_INCLUDED = ["Delivery & Installation", "On-site Supervision", "Basic Tool Kit & Ancillaries", "Standard Packing & Handling"];

// ---- the document --------------------------------------------------------------------------

export function QuotationDocument({ doc, theme }: { doc: QuotationDoc; theme: DocTheme }) {
  const { s, c } = make(theme);
  const co = doc.company;

  const functions = doc.functions.filter((f) => f.lines.length > 0);
  const dates = functions.map((f) => f.date).filter((d): d is string => Boolean(d));
  const eventDates = dateRange(dates) ?? longDate(doc.eventDate) ?? "To be confirmed";
  const venue = doc.venue ?? functions.find((f) => f.venue)?.venue ?? "To be confirmed";
  const issued = longDate(doc.issuedOn);
  const until = longDate(doc.validUntil);

  const metaFull = [
    { icon: "doc" as const, label: "QUOTATION NO.", value: doc.number },
    ...(issued ? [{ icon: "calendar" as const, label: "DATE", value: issued }] : []),
    ...(until ? [{ icon: "clock" as const, label: "VALID UNTIL", value: until }] : []),
  ];
  const metaEvent = [
    { icon: "calendar" as const, label: "EVENT DATES", value: eventDates },
    { icon: "pin" as const, label: "VENUE", value: venue },
    { icon: "user" as const, label: "CURATED FOR", value: doc.customerName },
  ];

  // Categories in the order they first appear; the cover table shows the first four and folds the rest into one.
  const categoryTotals = new Map<string, number>();
  for (const f of functions) for (const l of f.lines) categoryTotals.set(l.category, (categoryTotals.get(l.category) ?? 0) + l.amount);
  const categories = [...categoryTotals.keys()];
  const shown = categories.slice(0, 4);
  const hasOther = categories.length > 4;
  const columns = hasOther ? [...shown, "Other"] : shown;
  const amountIn = (f: DocFunction, column: string) =>
    f.lines
      .filter((l) => (column === "Other" ? !shown.includes(l.category) : l.category === column))
      .reduce((sum, l) => sum + l.amount, 0);
  const functionTotal = (f: DocFunction) => f.lines.reduce((sum, l) => sum + l.amount, 0);
  const colWidth = 60;

  const codeOf = (f: DocFunction, index: number) => `${(f.name.trim()[0] ?? "S").toUpperCase()}-${String(index + 1).padStart(2, "0")}`;
  /** Item codes follow the order of the detail page (by category), so a picture and its row carry the same code. */
  const codes = new Map<DocLine, string>();
  for (const f of functions) {
    let index = 0;
    const groups = new Map<string, DocLine[]>();
    for (const l of f.lines) groups.set(l.category, [...(groups.get(l.category) ?? []), l]);
    for (const lines of groups.values()) for (const l of lines) codes.set(l, codeOf(f, index++));
  }
  const byCategory = (f: DocFunction) => {
    const groups = new Map<string, DocLine[]>();
    for (const l of f.lines) groups.set(l.category, [...(groups.get(l.category) ?? []), l]);
    return [...groups.entries()];
  };

  /** A function's lines that sit in a section of the event, by section in the order each first appears. */
  const bySection = (f: DocFunction) => {
    const groups = new Map<string, DocLine[]>();
    for (const l of f.lines) {
      const name = l.section?.trim();
      if (name) groups.set(name, [...(groups.get(name) ?? []), l]);
    }
    return [...groups.entries()];
  };
  const hasSections = functions.some((f) => bySection(f).length > 0);

  const detailRow = (l: DocLine) => (
    <View style={[s.tr, s.side]} key={codes.get(l)} wrap={false}>
          <Text style={[s.cellCenter, s.gold, { width: 36, fontSize: 8 }]}>{codes.get(l)}</Text>
          <View style={{ flex: 1, paddingHorizontal: 6 }}>
            <Text style={{ fontWeight: 600 }}>{l.name}</Text>
            {l.variant ? <Text style={[s.muted, { fontSize: 7.5, marginTop: 1 }]}>{l.variant}</Text> : null}
            {l.section ? <Text style={[s.gold, { fontSize: 7.5, marginTop: 1 }]}>{l.section}</Text> : null}
            {l.contents ? <Text style={[s.muted, { fontSize: 7.5, marginTop: 1 }]}>Includes: {l.contents}</Text> : null}
            {l.remark ? <Text style={[s.muted, { fontSize: 7.5, marginTop: 1 }]}>{l.remark}</Text> : null}
            {l.paint ? <Text style={[s.muted, { fontSize: 7.5, marginTop: 1 }]}>{l.paint}</Text> : null}
          </View>
          <View style={{ width: 52, alignItems: "center" }}>
            <Text style={s.cellCenter}>{l.quantity}</Text>
            {/* Pieces are what QTY means; a length or an area says what it counts. */}
            {l.contents || (l.rateType && l.rateType !== "Qty") ? (
              <Text style={[s.muted, { fontSize: 6.5, marginTop: 1 }]}>{unitOf(l)}</Text>
            ) : null}
          </View>
          <View style={{ width: 66, alignItems: "center" }}>
            <Text style={s.cellCenter}>{number(l.rate)}</Text>
            {l.contents ? (
              <Text style={[s.muted, { fontSize: 6.5, marginTop: 1 }]}>/ set / day</Text>
            ) : l.rateType && l.rateType !== "Qty" ? (
              <Text style={[s.muted, { fontSize: 6.5, marginTop: 1 }]}>{RATE_PER[l.rateType]}</Text>
            ) : null}
          </View>
          <Text style={[s.cellCenter, { width: 40 }]}>{l.days}</Text>
          <Text style={[s.cellCenter, { width: 78 }]}>{number(l.amount)}</Text>
        </View>
  );

  // ---- page breaks -------------------------------------------------------------------------------
  // The rules, for any quotation: a block that fits on a page is never cut in two; a longer one breaks between rows,
  // with its heading kept beside its first row and its total beside its last. Heights are estimates in points, on the
  // generous side, and FITS is well under what a page holds, so a block held whole can never run into the footer.
  const FITS = 540;
  // "Keep a heading with what follows" (minPresenceAhead) only works for a block that has others before it among its
  // siblings. So a long function's headings, tables and pictures are laid straight into the page, not in a group.
  const block = (key: string, whole: boolean, gap: number, content: React.ReactNode) =>
    whole ? (
      <View key={key} wrap={false} style={{ marginBottom: gap }}>
        {content}
      </View>
    ) : (
      <Fragment key={key}>
        {content}
        {gap ? <View style={{ height: gap }} /> : null}
      </Fragment>
    );
  const textLines = (text: string | null | undefined, perLine: number) => (text ? Math.ceil(text.length / perLine) : 0);
  const rowHeight = (l: DocLine) =>
    16 +
    12 * Math.max(1, textLines(l.name, 42)) +
    10 * (textLines(l.variant, 50) + textLines(l.contents ? `Includes: ${l.contents}` : null, 50) + textLines(l.remark, 50) + textLines(l.paint, 50)) + (l.section ? 10 : 0);
  const detailHeight = (f: DocFunction) =>
    byCategory(f).reduce(
      (sum, [, lines]) => sum + 34 + 21 + 28 + lines.reduce((rows, l) => rows + rowHeight(l), 0),
      70 + 12 * textLines(f.venue, 70) + 55,
    );
  /** One row of up to three picture tiles. */
  const tileRowHeight = (lines: DocLine[]) =>
    Math.max(...lines.map((l) => (pictureOf(l) ? 114 : 24) + 14 + 11 * textLines(`${l.name} ${l.variant ?? ""}`, 24))) + 10;
  const collectionHeight = (f: DocFunction) =>
    byCategory(f).reduce((sum, [, lines]) => {
      let height = sum + 30;
      for (let i = 0; i < lines.length; i += 3) height += tileRowHeight(lines.slice(i, i + 3));
      return height;
    }, 55 + 40);

  const tile = (l: DocLine) => {
      const src = pictureOf(l);
      return (
        <View style={s.tile} key={codes.get(l)} wrap={false}>
          {src ? (
            <View>
              {/* eslint-disable-next-line jsx-a11y/alt-text -- a PDF image has no alt text */}
              <Image src={src} style={s.tileImg} />
              <Text style={s.tileCode}>{codes.get(l)}</Text>
            </View>
          ) : (
            <View style={{ paddingHorizontal: 8, paddingTop: 7 }}>
              <Text style={[s.tileCode, { position: "relative", top: 0, left: 0, alignSelf: "flex-start" }]}>{codes.get(l)}</Text>
            </View>
          )}
          <View style={s.tileFoot}>
            <Text style={{ fontSize: 8, fontWeight: 600, flex: 1, paddingRight: 4 }}>
              {l.name}
              {l.variant ? ` · ${l.variant}` : ""}
            </Text>
            <Text style={{ fontSize: 8, color: c.gold }}>{l.quantity} {unitOf(l)}</Text>
          </View>
        </View>
      );
    };

  // The collection pages are part of the document whenever any item has a picture on record, loaded or not. An item
  // with no picture shows as a compact tile (code, name, quantity), not as a placeholder picture.
  // When the set-up by section pages carry the pictures, this by-category collection would show each product twice, so
  // it is left out; a quotation with no sections keeps it, as its only pictures.
  const imageLines = !hasSections && functions.some((f) => f.lines.some((l) => l.image));
  const pictureOf = (l: DocLine) => (l.image ? (doc.images[l.image] ?? null) : null);

  return (
    <Document title={`Quotation ${doc.number}`} author={co.name} subject={`Quotation for ${doc.customerName}`}>
      {/* ---------------- cover ---------------- */}
      <Page size="A4" style={s.page}>
        <Header
          s={s}
          doc={doc}
          big
          title="EVENT SELECTION"
          subtitle="Your Event. Your Selection."
          meta={[...metaFull, { icon: "doc", label: "STATUS", value: `${doc.status} · ${doc.statusNote}` }]}
        />
        <View style={s.body}>
          <View style={s.strip}>
            {[
              // Each cell is as wide as its text needs, so a name, an email or a date is never broken across lines;
              // only the venue, which has spaces to wrap at, gives way when the row is full.
              { icon: "user" as const, label: "CURATED FOR", value: doc.customerName, fit: true },
              { icon: "mail" as const, label: "CONTACT", value: doc.customerEmail ?? doc.customerPhone ?? "—", fit: true },
              { icon: "calendar" as const, label: "EVENT DATES", value: eventDates, fit: true },
              { icon: "pin" as const, label: "VENUE", value: venue, fit: false },
            ].map((cell, index, all) => (
              <View
                key={cell.label}
                style={[s.stripCell, index === all.length - 1 ? s.stripLast : {}, cell.fit ? { flexGrow: 0, flexShrink: 0 } : { flexGrow: 1, flexBasis: 0 }]}
              >
                <View style={s.stripIcon}>
                  <Icon name={cell.icon} color={c.gold} size={12} />
                </View>
                <View style={cell.fit ? { paddingRight: 14 } : { flex: 1, paddingRight: 4 }}>
                  <Text style={s.stripLabel}>{cell.label}</Text>
                  <Text style={s.stripValue}>{cell.value}</Text>
                </View>
              </View>
            ))}
          </View>

          <Text style={s.sectionTitle}>01.  EVENT WISE SUMMARY</Text>
          <View style={s.table}>
            <View style={s.thead}>
              <Text style={[s.th, { flex: 1, textAlign: "left" }]}>FUNCTION / EVENT</Text>
              <Text style={[s.th, { width: 70 }]}>DATE</Text>
              {columns.map((col) => (
                <Text key={col} style={[s.th, { width: colWidth }]}>
                  {col.toUpperCase()} (₹)
                </Text>
              ))}
              <Text style={[s.th, { width: 72, color: HEAD_GOLD }]}>SUBTOTAL (₹)</Text>
            </View>
            {functions.map((f) => (
              <View style={s.tr} key={f.name} wrap={false}>
                <Text style={{ flex: 1, fontWeight: 600 }}>{f.name.toUpperCase()}</Text>
                <Text style={[s.cellCenter, { width: 70, fontSize: 8 }]}>{shortDate(f.date) ?? "—"}</Text>
                {columns.map((col) => (
                  <Text key={col} style={[s.cellCenter, { width: colWidth }]}>
                    {number(amountIn(f, col), 0)}
                  </Text>
                ))}
                <Text style={[s.cellCenter, s.gold, { width: 72 }]}>{number(functionTotal(f), 0)}</Text>
              </View>
            ))}
            <View style={[s.tr, s.trTotal]} wrap={false}>
              <Text style={{ flex: 1, fontWeight: 700 }}>TOTAL</Text>
              <Text style={{ width: 70 }} />
              {columns.map((col) => (
                <Text key={col} style={[s.cellCenter, s.gold, { width: colWidth }]}>
                  {number(functions.reduce((sum, f) => sum + amountIn(f, col), 0), 0)}
                </Text>
              ))}
              <Text style={[s.cellCenter, s.gold, { width: 72, fontSize: 10.5 }]}>
                {number(functions.reduce((sum, f) => sum + functionTotal(f), 0), 0)}
              </Text>
            </View>
          </View>

          <View style={{ flexDirection: "row", gap: 16, marginTop: 4 }} wrap={false}>
            <View style={{ flex: 1 }}>
              <Text style={s.sectionTitle}>02.  COMMERCIAL SUMMARY</Text>
              {doc.subtotal != null ? <Row s={s} label="Subtotal (Before Taxes)" value={number(doc.subtotal)} /> : null}
              {doc.bundleDiscounts.map((d) => (
                <Row key={d.label} s={s} label={d.label} value={`− ${number(d.amount)}`} />
              ))}
              {doc.discount > 0 ? <Row s={s} label={doc.discountLabel ?? "Discount"} value={`− ${number(doc.discount)}`} /> : null}
              {/* GST is charged on the repaint, delivery, transportation and installation too, so they come before the taxable
                  amount; a quotation made before that has them after the tax. */}
              {doc.chargesTaxed ? (
                <>
                  {doc.repaint ? <Row s={s} label="Repaint Charges" value={number(doc.repaint)} /> : null}
                  {doc.delivery > 0 ? <Row s={s} label="Delivery" value={number(doc.delivery)} /> : null}
                  {doc.transportation > 0 ? <Row s={s} label="Transportation" value={number(doc.transportation)} /> : null}
                  {doc.installation > 0 ? <Row s={s} label="Installation" value={number(doc.installation)} /> : null}
                </>
              ) : null}
              {doc.taxable != null ? (
                <View style={{ borderTopWidth: 1, borderTopColor: c.border, marginTop: 4, paddingTop: 4 }}>
                  <Row s={s} label="Taxable Amount" value={number(doc.taxable)} />
                </View>
              ) : null}
              {doc.taxes.map((t) => (
                <Row key={t.label} s={s} label={t.label} value={number(t.amount)} />
              ))}
              {doc.chargesTaxed ? null : (
                <>
                  {doc.repaint ? <Row s={s} label="Repaint Charges (no GST)" value={number(doc.repaint)} /> : null}
                  {doc.delivery > 0 ? <Row s={s} label="Delivery" value={number(doc.delivery)} /> : null}
                  {doc.transportation > 0 ? <Row s={s} label="Transportation" value={number(doc.transportation)} /> : null}
                  {doc.installation > 0 ? <Row s={s} label="Installation" value={number(doc.installation)} /> : null}
                </>
              )}
              {doc.roundOff ? <Row s={s} label="Round Off" value={`${doc.roundOff > 0 ? "+" : "−"} ${number(Math.abs(doc.roundOff))}`} /> : null}
              <View style={{ borderTopWidth: 1, borderTopColor: c.border, marginTop: 4, paddingTop: 4 }}>
                <Row s={s} label={doc.deposit.label} value={number(doc.deposit.amount)} />
              </View>
            </View>
            <View style={{ width: 245, marginTop: 20 }}>
              <View style={s.grandBox}>
                <Text style={s.grandLabel}>GRAND TOTAL</Text>
                <Text style={s.grandValue}>{rupees(doc.total)}</Text>
                <Text style={s.grandWordsLabel}>Amount in Words</Text>
                <Text style={s.grandWords}>{amountInWords(doc.total)}</Text>
              </View>
            </View>
          </View>

          <View wrap={false}>
            <Text style={[s.sectionTitle, { textAlign: "center", marginTop: 16 }]}>WHAT&apos;S INCLUDED</Text>
            <View style={[s.table, { flexDirection: "row", paddingVertical: 10 }]}>
              {STATIC_INCLUDED.map((item, index) => (
                <View
                  key={item}
                  style={{ flex: 1, alignItems: "center", paddingHorizontal: 6, borderLeftWidth: index ? 1 : 0, borderLeftColor: c.border }}
                >
                  <Text style={{ fontSize: 8.5, textAlign: "center" }}>{item}</Text>
                </View>
              ))}
            </View>

            <View style={{ flexDirection: "row", marginTop: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.card, padding: 10, alignItems: "center" }}>
              {doc.qr.whatsapp ? (
                <View style={{ flexDirection: "row", alignItems: "center", width: 200 }}>
                  {/* eslint-disable-next-line jsx-a11y/alt-text -- a PDF image has no alt text */}
                  <Image src={doc.qr.whatsapp} style={{ width: 58, height: 58, marginRight: 8 }} />
                  <View>
                    <Text style={{ fontSize: 8, fontWeight: 600 }}>Scan to WhatsApp us</Text>
                    {co.phone ? <Text style={[s.muted, { fontSize: 8, marginTop: 2 }]}>{co.phone}</Text> : null}
                  </View>
                </View>
              ) : null}
              <View style={{ flex: 1, paddingHorizontal: 12 }}>
                <Text style={{ fontSize: 9, fontWeight: 600 }}>Thank you for considering {co.name}.</Text>
                <Text style={[s.muted, { fontSize: 8, marginTop: 2 }]}>We look forward to being a part of your special event.</Text>
              </View>
            </View>
          </View>
        </View>
        <Footer s={s} company={co} />
      </Page>

      {/* ---------------- each function; short ones share a page ---------------- */}
      <Page size="A4" style={s.page}>
        <Header s={s} doc={doc} title="DETAILED SELECTION & ESTIMATE" subtitle={`Quotation No. : ${doc.number}`} meta={metaEvent} />
        <View style={s.body}>
      {functions.map((f, fi) => {
        const whole = detailHeight(f) <= FITS;
        const categories = byCategory(f);
        const total = (
          <View style={s.fnTotal}>
            <Text style={s.fnTotalLabel}>{f.name.toUpperCase()} SELECTION TOTAL</Text>
            <Text style={s.fnTotalValue}>{rupees(functionTotal(f))}</Text>
          </View>
        );
        return block(`fn-${f.name}-${fi}`, whole, fi < functions.length - 1 ? 22 : 0, (
          <>
            <View style={s.fnHead} wrap={false} minPresenceAhead={whole ? undefined : 220}>
              <View style={s.fnBadge}>
                  <Text style={{ color: c.gold, fontWeight: 700, fontSize: 12 }}>{String(fi + 1).padStart(2, "0")}</Text>
                </View>
                <View>
                  <Text style={s.fnTitle}>{f.name.toUpperCase()}</Text>
                  <Text style={s.fnLine}>
                    {[longDate(f.date)?.toUpperCase(), clock(f.startTime) ? `${clock(f.startTime)} ONWARDS` : null].filter(Boolean).join("   |   ") ||
                      "Date and time to be confirmed"}
                  </Text>
                  {f.venue ? <Text style={s.muted}>Venue: {f.venue}</Text> : null}
                </View>
            </View>

            {categories.map(([category, lines], ci) => (
              <Fragment key={category}>
                <View style={s.catRow} wrap={false} minPresenceAhead={190}>
                  <View style={s.catBadge}>
                    <Text style={{ color: c.gold, fontSize: 8, fontWeight: 700 }}>{String.fromCharCode(65 + ci)}</Text>
                  </View>
                  <Text style={s.catTitle}>
                    {String.fromCharCode(65 + ci)}.  {category.toUpperCase()}
                  </Text>
                </View>
                <View>
                  <View style={s.thead} fixed>
                    <Text style={[s.th, { width: 36 }]}>#</Text>
                    <Text style={[s.th, { flex: 1 }]}>ITEM</Text>
                    <Text style={[s.th, { width: 52 }]}>QTY</Text>
                    <Text style={[s.th, { width: 66 }]}>RATE (₹)</Text>
                    <Text style={[s.th, { width: 40 }]}>DAYS</Text>
                    <Text style={[s.th, { width: 78 }]}>AMOUNT (₹)</Text>
                  </View>
                  {lines.slice(0, -1).map(detailRow)}
                  {/* The last row goes with the totals under it: a total never stands alone on a page. */}
                  <View wrap={false}>
                    {lines.slice(-1).map(detailRow)}
                    <View style={[s.tr, s.side, s.trTotal, { borderBottomWidth: 1, borderBottomColor: c.border }]}>
                      <Text style={{ flex: 1, textAlign: "right", fontWeight: 700, paddingRight: 10, fontSize: 8 }}>
                        {category.toUpperCase()} TOTAL
                      </Text>
                      <Text style={[s.cellCenter, s.gold, { width: 78, fontSize: 10.5 }]}>
                        {number(lines.reduce((sum, l) => sum + l.amount, 0))}
                      </Text>
                    </View>
                    {ci === categories.length - 1 ? total : null}
                  </View>
                </View>
              </Fragment>
            ))}
          </>
        ));
      })}
        </View>
        <Footer s={s} company={co} />
      </Page>

      {/* ---------------- picture collection ---------------- */}
      {imageLines ? (
        <Page size="A4" style={s.page}>
          <Header s={s} doc={doc} title="SELECTED COLLECTION" subtitle="A VISUAL REFERENCE OF YOUR SELECTIONS" meta={metaEvent} />
          <View style={s.body}>
            {functions.map((f, fi) => {
              const whole = collectionHeight(f) <= FITS;
              const categories = byCategory(f);
              const lastFunction = fi === functions.length - 1;
              return block(`col-${f.name}-${fi}`, whole, lastFunction ? 0 : 14, (
                <>
                  <View style={s.fnHead} wrap={false} minPresenceAhead={whole ? undefined : 220}>
                    <View style={s.fnBadge}>
                      <Text style={{ color: c.gold, fontWeight: 700, fontSize: 12 }}>{String(fi + 1).padStart(2, "0")}</Text>
                    </View>
                    <View>
                      <Text style={[s.fnTitle, { fontSize: 15 }]}>{f.name.toUpperCase()} COLLECTION</Text>
                      <Text style={s.fnLine}>
                        {[longDate(f.date)?.toUpperCase(), clock(f.startTime) ? `${clock(f.startTime)} ONWARDS` : null].filter(Boolean).join("   |   ")}
                      </Text>
                    </View>
                  </View>
                  {categories.map(([category, lines], ci) => {
                    // The function's last row of pictures goes with its total (and, at the very end, the note).
                    const last = ci === categories.length - 1;
                    const split = last ? lines.length - (lines.length % 3 || 3) : lines.length;
                    const rule = (
                      <View style={s.catRule} wrap={false} minPresenceAhead={170}>
                        <View style={s.catRuleLine} />
                        <Text style={s.catRuleText}>{category.toUpperCase()}</Text>
                        <View style={s.catRuleLine} />
                      </View>
                    );
                    return (
                      <Fragment key={category}>
                        {split > 0 ? rule : null}
                        {split > 0 ? <View style={s.grid}>{lines.slice(0, split).map(tile)}</View> : null}
                        {last ? (
                          <View wrap={false} style={{ marginTop: split > 0 ? 10 : 0 }}>
                            {split > 0 ? null : rule}
                            <View style={s.grid}>{lines.slice(split).map(tile)}</View>
                            <View style={{ alignSelf: "flex-end", marginTop: 8, flexDirection: "row", borderWidth: 1, borderColor: c.border }}>
                              <Text style={{ paddingVertical: 6, paddingHorizontal: 12, fontSize: 8.5, fontWeight: 600 }}>{f.name.toUpperCase()} TOTAL</Text>
                              <Text style={{ backgroundColor: c.gold, color: "#ffffff", fontWeight: 700, paddingVertical: 6, paddingHorizontal: 14, fontSize: 10.5 }}>
                                {rupees(functionTotal(f))}
                              </Text>
                            </View>
                            {lastFunction ? <Text style={s.note}>NOTE: Images are for reference only. Actual products may vary slightly in colour, texture &amp; finish.</Text> : null}
                          </View>
                        ) : null}
                      </Fragment>
                    );
                  })}
                </>
              ));
            })}
          </View>
          <Footer s={s} company={co} />
        </Page>
      ) : null}

      {/* ---------------- set-up by section: what goes where, with pictures ---------------- */}
      {hasSections ? (
        <Page size="A4" style={s.page}>
          <Header s={s} doc={doc} title="SET-UP BY SECTION" subtitle="WHAT GOES WHERE AT YOUR EVENT" meta={metaEvent} />
          <View style={s.body}>
            {functions.map((f, fi) => {
              const sections = bySection(f);
              if (sections.length === 0) return null;
              return (
                <Fragment key={`set-${f.name}-${fi}`}>
                  <View style={s.fnHead} wrap={false} minPresenceAhead={220}>
                    <View style={s.fnBadge}>
                      <Text style={{ color: c.gold, fontWeight: 700, fontSize: 12 }}>{String(fi + 1).padStart(2, "0")}</Text>
                    </View>
                    <View>
                      <Text style={[s.fnTitle, { fontSize: 15 }]}>{f.name.toUpperCase()}</Text>
                      <Text style={s.fnLine}>
                        {[longDate(f.date)?.toUpperCase(), clock(f.startTime) ? `${clock(f.startTime)} ONWARDS` : null].filter(Boolean).join("   |   ")}
                      </Text>
                    </View>
                  </View>
                  {sections.map(([section, lines]) => (
                    <Fragment key={section}>
                      <View style={s.catRule} wrap={false} minPresenceAhead={170}>
                        <View style={s.catRuleLine} />
                        <Text style={s.catRuleText}>{section.toUpperCase()}</Text>
                        <View style={s.catRuleLine} />
                      </View>
                      <View style={s.grid}>{lines.map(tile)}</View>
                    </Fragment>
                  ))}
                  <View style={{ height: 14 }} />
                </Fragment>
              );
            })}
            <Text style={s.note}>
              NOTE: {functions.some((f) => f.lines.some((l) => !l.section?.trim())) ? "Items without a section are on the selection pages only. " : ""}Images are for reference only.
            </Text>
          </View>
          <Footer s={s} company={co} />
        </Page>
      ) : null}

      {/* ---------------- payment, terms, confirmation ---------------- */}
      <Page size="A4" style={s.page}>
        <Header s={s} doc={doc} title="TERMS, PAYMENT & CONFIRMATION" subtitle={`Quotation No. : ${doc.number}`} meta={metaEvent} />
        <View style={s.body}>
          <View style={[s.pair, { marginTop: -4 }]} wrap={functions.length > 14}>
            <View style={s.panel}>
              <Text style={s.panelHead}>PAYMENT DETAILS</Text>
              <View style={[s.panelBody, { flexDirection: "row" }]}>
                {doc.qr.upi ? (
                  <View style={{ width: 84, alignItems: "center", marginRight: 10 }}>
                    <Text style={{ fontSize: 7.5, marginBottom: 4 }}>SCAN TO PAY</Text>
                    {/* eslint-disable-next-line jsx-a11y/alt-text -- a PDF image has no alt text */}
                    <Image src={doc.qr.upi} style={{ width: 72, height: 72 }} />
                    <Text style={{ fontSize: 7, marginTop: 4, fontWeight: 600 }}>UPI ID</Text>
                    <Text style={{ fontSize: 7, textAlign: "center", maxWidth: 84 }}>{co.upiId}</Text>
                  </View>
                ) : null}
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.gold, fontWeight: 700, fontSize: 8, marginBottom: 3 }}>BANK TRANSFER</Text>
                  <Text style={{ fontWeight: 700, marginBottom: 4 }}>{co.name}</Text>
                  {[
                    ["Bank Name", co.bankName],
                    ["A/C No.", co.bankAccount],
                    ["IFSC Code", co.bankIfsc],
                  ]
                    .filter(([, value]) => value)
                    .map(([label, value]) => (
                      <View key={label} style={{ flexDirection: "row", paddingVertical: 2 }}>
                        <Text style={[s.muted, { width: 52, fontSize: 8 }]}>{label}</Text>
                        <Text style={{ flex: 1, fontSize: 8, minWidth: 0 }}>{value}</Text>
                      </View>
                    ))}
                  {!co.bankName && !co.bankAccount && !co.upiId ? (
                    <Text style={s.muted}>Payment details will be shared on confirmation.</Text>
                  ) : null}
                  {co.gstin || co.pan ? (
                    <Text style={{ fontSize: 7.5, marginTop: 4 }}>
                      {[co.gstin && `GSTIN ${co.gstin}`, co.pan && `PAN ${co.pan}`].filter(Boolean).join("   ·   ")}
                    </Text>
                  ) : null}
                  {co.phone ? <Text style={{ color: c.gold, fontSize: 7.5, marginTop: 6 }}>Please share the payment screenshot on {co.phone}</Text> : null}
                </View>
              </View>
            </View>

            <View style={s.panel}>
              <Text style={s.panelHead}>COMMERCIAL SUMMARY</Text>
              <View style={s.panelBody}>
                {functions.map((f, i) => (
                  <View key={f.name} style={[s.row, { paddingVertical: 2 }]}>
                    <Text>
                      {i + 1}.  {f.name}
                      {f.date ? ` (${shortDate(f.date)?.slice(0, -5)})` : ""}
                    </Text>
                    <Text>{rupees(functionTotal(f))}</Text>
                  </View>
                ))}
                <View style={{ borderTopWidth: 1, borderTopColor: c.border, marginTop: 4, paddingTop: 4 }}>
                  {doc.subtotal != null ? <Row s={s} label="SUB TOTAL" value={rupees(doc.subtotal)} bold /> : null}
                  {/* The same discounts as page 1, so that this page adds up to its grand total too. */}
                  {doc.bundleDiscounts.map((d, i) => (
                    <Row key={`${d.label}-${i}`} s={s} label={d.label} value={`− ${rupees(d.amount)}`} />
                  ))}
                  {doc.discount > 0 ? <Row s={s} label={doc.discountLabel ?? "Discount"} value={`− ${rupees(doc.discount)}`} /> : null}
                  {doc.chargesTaxed ? (
                    <>
                      {doc.repaint ? <Row s={s} label="Repaint Charges" value={rupees(doc.repaint)} /> : null}
                      {doc.delivery > 0 ? <Row s={s} label="Delivery" value={rupees(doc.delivery)} /> : null}
                      {doc.transportation > 0 ? <Row s={s} label="Transportation" value={rupees(doc.transportation)} /> : null}
                      {doc.installation > 0 ? <Row s={s} label="Installation" value={rupees(doc.installation)} /> : null}
                    </>
                  ) : null}
                  {doc.taxable != null && (doc.chargesTaxed || doc.discount > 0 || doc.bundleDiscounts.length > 0) ? (
                    <Row s={s} label="Taxable Amount" value={rupees(doc.taxable)} />
                  ) : null}
                  {doc.taxes.map((t) => (
                    <Row key={t.label} s={s} label={t.label} value={rupees(t.amount)} />
                  ))}
                  {doc.chargesTaxed ? null : (
                    <>
                      {doc.repaint ? <Row s={s} label="Repaint Charges (no GST)" value={rupees(doc.repaint)} /> : null}
                      {doc.delivery > 0 ? <Row s={s} label="Delivery" value={rupees(doc.delivery)} /> : null}
                      {doc.transportation > 0 ? <Row s={s} label="Transportation" value={rupees(doc.transportation)} /> : null}
                      {doc.installation > 0 ? <Row s={s} label="Installation" value={rupees(doc.installation)} /> : null}
                    </>
                  )}
                  {doc.roundOff ? <Row s={s} label="Round Off" value={`${doc.roundOff > 0 ? "+" : "−"} ${rupees(Math.abs(doc.roundOff))}`} /> : null}
                </View>
                <View style={{ flexDirection: "row", marginTop: 6, borderWidth: 1, borderColor: c.gold }}>
                  <Text style={{ flex: 1, backgroundColor: c.soft, color: c.gold, fontWeight: 700, paddingVertical: 6, paddingHorizontal: 8 }}>GRAND TOTAL</Text>
                  <Text style={{ backgroundColor: c.gold, color: "#ffffff", fontWeight: 700, paddingVertical: 6, paddingHorizontal: 10, fontSize: 11 }}>{rupees(doc.total)}</Text>
                </View>
                <Text style={[s.muted, { fontSize: 7, marginTop: 4 }]}>{doc.deposit.label}: {rupees(doc.deposit.amount)}</Text>
              </View>
            </View>
          </View>

          {doc.policies.length > 0 ? (
            <View wrap={false}>
              <Text style={[s.sectionTitle, { textAlign: "center", marginTop: 10, marginBottom: 3 }]}>TERMS &amp; CONDITIONS</Text>
              <Text style={[s.termText, { textAlign: "center" }]}>
                This quotation is subject to our {doc.policies.join(", ")}. The full text is on the pages that follow.
              </Text>
            </View>
          ) : null}

          <View style={s.notes} wrap={false}>
            <Text style={{ color: c.gold, fontWeight: 700, fontSize: 8.5, width: 80 }}>IMPORTANT NOTES</Text>
            <View style={{ flex: 1 }}>
              <Text style={s.termText}>•  All measurements are approximate.</Text>
              <Text style={s.termText}>•  Colours &amp; textures may vary slightly from images.</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.termText}>•  Items are subject to availability.</Text>
              <Text style={s.termText}>•  {co.name} reserves the right to substitute with an equivalent item if required.</Text>
            </View>
          </View>

          <View style={s.confirm} wrap={false}>
            <View style={{ flex: 1, padding: 12 }}>
              <Text style={{ color: c.gold, fontWeight: 700, fontSize: 9, marginBottom: 4 }}>CONFIRM YOUR SELECTION</Text>
              <Text style={s.termText}>We would love to bring your vision to life. Kindly review the selection and let us know your confirmation.</Text>
              <Text style={[s.termText, { marginTop: 4, fontWeight: 600 }]}>
                {[co.phone, co.email].filter(Boolean).join("   ·   ")}
              </Text>
            </View>
          </View>
        </View>
        <Footer s={s} company={co} />
      </Page>

      {/* ---------------- the policies, in full ---------------- */}
      {doc.policyTexts.length > 0 ? (
        <Page size="A4" style={s.page}>
          <Header s={s} doc={doc} title="POLICIES" subtitle={`Quotation No. : ${doc.number}`} meta={metaEvent} />
          <View style={s.body}>
            {doc.policyTexts.map((policy) => {
              const paragraphs = policy.body
                .split(/\n{2,}/)
                .map((paragraph) => paragraph.trim())
                .filter(Boolean);
              // A very long first paragraph is cut at a sentence, so the heading still has text to travel with.
              if (paragraphs[0] && paragraphs[0].length > 900) {
                const stop = paragraphs[0].lastIndexOf(". ", 600);
                const cut = stop > 0 ? stop + 1 : paragraphs[0].lastIndexOf(" ", 600);
                if (cut > 0) paragraphs.splice(0, 1, paragraphs[0].slice(0, cut), paragraphs[0].slice(cut).trim());
              }
              const [first, ...rest] = paragraphs;
              const text = { fontSize: 8.5, lineHeight: 1.45, marginBottom: 5 };
              return (
                <View key={`${policy.title}-${policy.version}`} style={{ marginBottom: 14 }}>
                  {/* Heading, version and first paragraph move to the next page together. */}
                  <View wrap={(first?.length ?? 0) > 2500}>
                    <Text style={{ fontFamily: "Playfair Display", fontWeight: 700, color: c.gold, fontSize: 13 }}>{policy.title}</Text>
                    <Text style={[s.muted, { fontSize: 7.5, marginTop: 2, marginBottom: 6 }]}>Version {policy.version}</Text>
                    {first ? <Text style={text}>{first}</Text> : null}
                  </View>
                  {rest.map((paragraph, index) => (
                    <Text key={index} style={text}>
                      {paragraph}
                    </Text>
                  ))}
                </View>
              );
            })}
          </View>
          <Footer s={s} company={co} />
        </Page>
      ) : null}
    </Document>
  );
}
