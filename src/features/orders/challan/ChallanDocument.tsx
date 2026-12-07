/**
 * An order's delivery challan as a PDF, in the quotation's header and footer: the items with their pictures and a box to tick
 * as each is loaded, then a place for each side to sign. For a truck or porter load (`load`), only what that vehicle carries,
 * with its number, vehicle, driver, pickup and drop; without one, the whole order, known by the order number.
 */
import { Document, Image, Link, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { Fragment } from "react";
import {
  Footer,
  HEAD,
  Header,
  longDate,
  make,
  type DocCompany,
  type DocTheme,
  type IconName,
} from "@/features/quotations/components/QuotationDocument";

export interface ChallanEntry {
  name: string;
  variant: string | null;
  remark: string | null;
  /** "Haldi · 25 Oct 2026"; null when the quotation has no functions. */
  occasion: string | null;
  quantity: number;
  /** What the quantity counts when it is not pieces ("SQ FT", "RFT"); null for pieces. */
  unit: string | null;
  /** A key of `ChallanDoc.images`; null when there is no picture. */
  image: string | null;
  /** For an item of a Mini Bundle's sets: its items follow one another under one heading. */
  set: { id: string; label: string } | null;
  /** The warehouse it is picked up from, on a truck's challan. */
  pickup?: string | null;
}

/** One truck or porter load. */
export interface ChallanLoad {
  number: string;
  /** "GJ06 AB 1234 · Tempo" or the porter's company and vehicle. */
  vehicle: string;
  driver: string | null;
  drop: string | null;
  /** "12 Dec 2026 · 08:30", when set. */
  leaves: string | null;
}

export interface ChallanDoc {
  orderNumber: string;
  quotationNumber: string | null;
  /** yyyy-MM-dd */
  preparedOn: string;
  eventDate: string | null;
  venue: string | null;
  customer: { name: string; phone: string | null; email: string | null; address: string | null; gstin: string | null };
  entries: ChallanEntry[];
  /** The warehouses to pick up from, each with its Google Maps link when it has an address or point. */
  pickups: { name: string; address: string | null; map: string | null }[];
  /** The delivery place in Google Maps; null when there is no address at all. */
  dropMap: string | null;
  company: DocCompany;
  images: Record<string, string>;
  picturesMissing: number;
  load?: ChallanLoad;
}

const PHOTO = 58;

function styles(c: ReturnType<typeof make>["c"]) {
  return StyleSheet.create({
    party: { flexDirection: "row", gap: 14, marginTop: 10 },
    partyBox: { flex: 1, borderWidth: 1, borderColor: c.border, backgroundColor: c.card, padding: 8 },
    partyLabel: { color: c.gold, fontSize: 7, fontWeight: 700, letterSpacing: 0.8, marginBottom: 3 },
    partyName: { fontWeight: 700, fontSize: 10 },
    partyLine: { color: c.muted, fontSize: 8, marginTop: 1.5 },
    mapLink: { color: c.gold, fontSize: 8, fontWeight: 700, marginTop: 3, textDecoration: "underline", alignSelf: "flex-start" },
    headRow: { flexDirection: "row", alignItems: "center", backgroundColor: HEAD, paddingVertical: 6, paddingHorizontal: 8, marginTop: 12 },
    th: { color: "#ffffff", fontSize: 7, fontWeight: 600, letterSpacing: 0.4 },
    row: { flexDirection: "row", alignItems: "center", paddingVertical: 6, paddingHorizontal: 8, borderWidth: 1, borderTopWidth: 0, borderColor: c.border, backgroundColor: c.card },
    tick: { width: 34, alignItems: "center" },
    box: { width: 13, height: 13, borderWidth: 1.2, borderColor: c.text },
    no: { width: 24, color: c.muted, fontSize: 8 },
    photo: { width: PHOTO + 10, alignItems: "center" },
    photoBox: { width: PHOTO, height: PHOTO, borderWidth: 1, borderColor: c.border, backgroundColor: "#ffffff", alignItems: "center", justifyContent: "center" },
    photoImg: { width: PHOTO - 2, height: PHOTO - 2, objectFit: "contain" },
    item: { flex: 1, paddingRight: 8 },
    name: { fontWeight: 700, fontSize: 9.5 },
    chip: { alignSelf: "flex-start", backgroundColor: c.soft, fontSize: 7.5, fontWeight: 600, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, marginTop: 3 },
    detail: { color: c.muted, fontSize: 7.5, marginTop: 3 },
    remark: { fontSize: 7.5, marginTop: 3, paddingLeft: 6, borderLeftWidth: 2, borderLeftColor: c.gold },
    setHead: { paddingTop: 6, paddingBottom: 3 },
    setName: { fontWeight: 700, fontSize: 8.5, color: c.gold },
    qty: { width: 64, alignItems: "flex-end" },
    qtyValue: { color: c.gold, fontWeight: 700, fontSize: 16, lineHeight: 1 },
    qtyLabel: { color: c.muted, fontSize: 6, letterSpacing: 0.8, marginTop: 2 },
    sign: { flexDirection: "row", gap: 30, marginTop: 34 },
    signBox: { flex: 1 },
    signSpace: { height: 62, borderBottomWidth: 1, borderBottomColor: c.text },
    signWho: { fontWeight: 700, fontSize: 9, marginTop: 5 },
    signLine: { color: c.muted, fontSize: 7.5, marginTop: 8 },
  });
}

/** Every challan given, one after the other in one file (a page set each). */
export function ChallanDocument({ docs, theme }: { docs: ChallanDoc[]; theme: DocTheme }) {
  const first = docs[0];
  const title = docs.length === 1 && first.load ? `Delivery challan ${first.load.number}` : `Delivery challan ${first.orderNumber}`;
  return (
    <Document title={title} author={first.company.name} subject={`Delivery challan for ${first.customer.name}`}>
      {docs.map((doc, i) => (
        <ChallanPage key={doc.load?.number ?? i} doc={doc} theme={theme} />
      ))}
    </Document>
  );
}

function ChallanPage({ doc, theme }: { doc: ChallanDoc; theme: DocTheme }) {
  const { s, c } = make(theme);
  const x = styles(c);
  const co = doc.company;
  const load = doc.load;
  const meta = [
    ...(load ? [{ icon: "doc" as IconName, label: "CHALLAN NO.", value: load.number }] : []),
    { icon: "doc" as IconName, label: "ORDER NO.", value: doc.orderNumber },
    { icon: "calendar" as IconName, label: "EVENT DATE", value: longDate(doc.eventDate) ?? "To be confirmed" },
    { icon: "pin" as IconName, label: "VENUE", value: doc.venue ?? "To be confirmed" },
    { icon: "user" as IconName, label: "CUSTOMER", value: doc.customer.name },
  ].slice(0, 4);
  const subtitle = load
    ? `${load.number} · order ${doc.orderNumber}`
    : doc.quotationNumber
      ? `Order ${doc.orderNumber} · from ${doc.quotationNumber}`
      : `Order ${doc.orderNumber}`;
  // Pieces only: square feet and running feet are not units, and adding them to pieces would mean nothing.
  const pieces = doc.entries.reduce((sum, e) => sum + (e.unit ? 0 : e.quantity), 0);
  const cu = doc.customer;

  const row = (e: ChallanEntry, i: number) => {
    const picture = e.image ? (doc.images[e.image] ?? null) : null;
    return (
      <Fragment key={`${e.name}-${i}`}>
      {e.set && doc.entries[i - 1]?.set?.id !== e.set.id ? (
        <View style={x.setHead} wrap={false} minPresenceAhead={60}>
          <Text style={x.setName}>Mini Bundle: {e.set.label}</Text>
        </View>
      ) : null}
      <View style={x.row} wrap={false}>
        <View style={x.tick}>
          <View style={x.box} />
        </View>
        <Text style={x.no}>{i + 1}</Text>
        <View style={x.photo}>
          <View style={x.photoBox}>
            {picture ? (
              // eslint-disable-next-line jsx-a11y/alt-text -- a PDF image has no alt text
              <Image src={picture} style={x.photoImg} />
            ) : (
              <Text style={[s.muted, { fontSize: 6.5 }]}>No picture</Text>
            )}
          </View>
        </View>
        <View style={x.item}>
          <Text style={x.name}>{e.name}</Text>
          {e.variant ? <Text style={x.chip}>{e.variant}</Text> : null}
          {e.pickup ? <Text style={x.detail}>From {e.pickup}</Text> : null}
          {e.occasion ? <Text style={x.detail}>{e.occasion}</Text> : null}
          {e.remark ? <Text style={x.remark}>{e.remark}</Text> : null}
        </View>
        <View style={x.qty}>
          <Text style={x.qtyValue}>{e.quantity}</Text>
          <Text style={x.qtyLabel}>{e.unit ?? (e.quantity === 1 ? "UNIT" : "UNITS")}</Text>
        </View>
      </View>
      </Fragment>
    );
  };

  return (
      <Page size="A4" style={s.page}>
        <Header s={s} doc={doc} big title="DELIVERY CHALLAN" subtitle={subtitle} meta={meta} />
        <View style={s.body}>
          <View style={x.party} wrap={false}>
            <View style={x.partyBox}>
              <Text style={x.partyLabel}>FROM</Text>
              <Text style={x.partyName}>{co.name}</Text>
              {co.address ? <Text style={x.partyLine}>{co.address}</Text> : null}
              {co.phone ? <Text style={x.partyLine}>{co.phone}</Text> : null}
              {co.gstin ? <Text style={x.partyLine}>GSTIN {co.gstin}</Text> : null}
            </View>
            <View style={x.partyBox}>
              <Text style={x.partyLabel}>DELIVER TO</Text>
              <Text style={x.partyName}>{cu.name}</Text>
              {cu.address ? <Text style={x.partyLine}>{cu.address}</Text> : null}
              {cu.phone || cu.email ? <Text style={x.partyLine}>{[cu.phone, cu.email].filter(Boolean).join(" · ")}</Text> : null}
              {cu.gstin ? <Text style={x.partyLine}>GSTIN {cu.gstin}</Text> : null}
              {load?.drop ? (
                <Text style={x.partyLine}>Drop: {load.drop}</Text>
              ) : doc.venue ? (
                <Text style={x.partyLine}>Venue: {doc.venue}</Text>
              ) : null}
              {doc.dropMap ? (
                <Link src={doc.dropMap} style={x.mapLink}>
                  Open delivery location in Google Maps
                </Link>
              ) : null}
            </View>
          </View>

          {load || doc.pickups.length > 0 ? (
            <View style={x.party} wrap={doc.pickups.length > 6}>
              {load ? (
                <View style={x.partyBox}>
                  <Text style={x.partyLabel}>VEHICLE</Text>
                  <Text style={x.partyName}>{load.vehicle}</Text>
                  {load.driver ? <Text style={x.partyLine}>Driver: {load.driver}</Text> : null}
                  {load.leaves ? <Text style={x.partyLine}>Leaves: {load.leaves}</Text> : null}
                </View>
              ) : null}
              <View style={x.partyBox}>
                <Text style={x.partyLabel}>PICKUP FROM</Text>
                {doc.pickups.map((p, i) => (
                  <View key={p.name} style={{ marginTop: i ? 6 : 0 }}>
                    <Text style={[x.partyName, { fontSize: 9 }]}>{p.name}</Text>
                    {p.address ? <Text style={x.partyLine}>{p.address}</Text> : null}
                    {p.map ? (
                      <Link src={p.map} style={x.mapLink}>
                        Open warehouse in Google Maps
                      </Link>
                    ) : null}
                  </View>
                ))}
                {doc.pickups.length === 0 ? <Text style={x.partyLine}>Typed items only</Text> : null}
              </View>
            </View>
          ) : null}

          <View style={[s.strip, { paddingVertical: 8, marginTop: 10 }]} wrap={false}>
            <Text style={{ fontSize: 8.5 }}>
              <Text style={{ color: c.gold, fontWeight: 700 }}>{doc.entries.length}</Text> items · <Text style={{ color: c.gold, fontWeight: 700 }}>{pieces}</Text> pieces · prepared{" "}
              {longDate(doc.preparedOn)}
            </Text>
          </View>

          <View style={x.headRow} fixed>
            <Text style={[x.th, { width: 34, textAlign: "center" }]}>CHECK</Text>
            <Text style={[x.th, { width: 24 }]}>NO.</Text>
            <Text style={[x.th, { width: PHOTO + 10, textAlign: "center" }]}>PICTURE</Text>
            <Text style={[x.th, { flex: 1 }]}>ITEM</Text>
            <Text style={[x.th, { width: 64, textAlign: "right" }]}>QUANTITY</Text>
          </View>
          {doc.entries.length === 0 ? <Text style={[s.muted, { marginTop: 12 }]}>{load ? "This challan has no items." : "This order has no items."}</Text> : null}
          {doc.entries.slice(0, -1).map(row)}

          {/* The last item goes with the signatures: they are never alone on a page, under an empty table heading. */}
          <View wrap={false}>
            {doc.entries.length > 0 ? row(doc.entries[doc.entries.length - 1], doc.entries.length - 1) : null}
            <View style={x.sign}>
              <View style={x.signBox}>
                <View style={x.signSpace} />
                <Text style={x.signWho}>For {co.name}</Text>
                <Text style={x.signLine}>Name:</Text>
                <Text style={x.signLine}>Date:</Text>
              </View>
              {load ? (
                <View style={x.signBox}>
                  <View style={x.signSpace} />
                  <Text style={x.signWho}>Driver</Text>
                  <Text style={x.signLine}>Name:</Text>
                  <Text style={x.signLine}>Date:</Text>
                </View>
              ) : null}
              <View style={x.signBox}>
                <View style={x.signSpace} />
                <Text style={x.signWho}>Received by (client)</Text>
                <Text style={x.signLine}>Name:</Text>
                <Text style={x.signLine}>Date:</Text>
              </View>
            </View>
          </View>
        </View>
        <Footer s={s} company={co} />
      </Page>
  );
}
