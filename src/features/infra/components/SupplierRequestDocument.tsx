import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { SupplierPdfData } from "@/features/infra/outsourcing";

const s = StyleSheet.create({
  page: { padding: 36, fontSize: 10, fontFamily: "Helvetica", color: "#222" },
  row: { flexDirection: "row", justifyContent: "space-between" },
  company: { fontSize: 14, fontFamily: "Helvetica-Bold" },
  muted: { color: "#666" },
  title: { fontSize: 16, fontFamily: "Helvetica-Bold", marginTop: 20, marginBottom: 4 },
  section: { marginTop: 14 },
  label: { fontSize: 8, color: "#666", textTransform: "uppercase", marginBottom: 2 },
  table: { marginTop: 14, borderTopWidth: 1, borderColor: "#ccc" },
  th: { flexDirection: "row", borderBottomWidth: 1, borderColor: "#ccc", paddingVertical: 4, fontFamily: "Helvetica-Bold" },
  tr: { flexDirection: "row", borderBottomWidth: 0.5, borderColor: "#ddd", paddingVertical: 5 },
  qty: { width: 60, textAlign: "right", paddingRight: 12 },
  item: { flex: 2 },
  use: { flex: 2, color: "#555" },
  footer: { marginTop: 24, lineHeight: 1.4 },
});

/** The request a rental supplier receives: who asks, what, when and where. Never the customer or a price. */
export function SupplierRequestDocument({ data }: { data: SupplierPdfData }) {
  return (
    <Document title={`Request for quotation ${data.docNumber}`} author={data.company.name}>
      <Page size="A4" style={s.page}>
        <View style={s.row}>
          <View>
            <Text style={s.company}>{data.company.name}</Text>
            {data.company.address ? <Text style={s.muted}>{data.company.address}</Text> : null}
            {data.company.phone ? <Text style={s.muted}>{data.company.phone}</Text> : null}
            {data.company.email ? <Text style={s.muted}>{data.company.email}</Text> : null}
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text>{data.docNumber}</Text>
            <Text style={s.muted}>{data.date}</Text>
          </View>
        </View>

        <Text style={s.title}>Request for quotation</Text>
        <Text style={s.muted}>Please quote your rental rate for the items below and tell us how many of each you can supply.</Text>

        <View style={[s.row, s.section]}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={s.label}>To</Text>
            <Text>{data.supplier.name || "Supplier"}</Text>
            {data.supplier.contact ? <Text style={s.muted}>{data.supplier.contact}</Text> : null}
            {data.supplier.phone ? <Text style={s.muted}>{data.supplier.phone}</Text> : null}
            {data.supplier.email ? <Text style={s.muted}>{data.supplier.email}</Text> : null}
          </View>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={s.label}>Needed</Text>
            <Text>{data.needed}</Text>
          </View>
          <View style={{ flex: 1.4 }}>
            <Text style={s.label}>Deliver to</Text>
            <Text>{data.deliverTo || "To be agreed"}</Text>
          </View>
        </View>

        <View style={s.table}>
          <View style={s.th}>
            <Text style={s.qty}>Qty</Text>
            <Text style={s.item}>Item</Text>
            <Text style={s.use}>Used as</Text>
          </View>
          {data.items.map((i, n) => (
            <View key={n} style={s.tr}>
              <Text style={s.qty}>{i.quantity}</Text>
              <Text style={s.item}>{i.item}</Text>
              <Text style={s.use}>{i.use}</Text>
            </View>
          ))}
        </View>

        {data.notes ? (
          <View style={s.section}>
            <Text style={s.label}>Notes</Text>
            <Text>{data.notes}</Text>
          </View>
        ) : null}

        <View style={s.footer}>
          <Text>Please reply with your rate and the quantity of each item you can supply{data.company.phone ? `, or call us on ${data.company.phone}` : ""}.</Text>
          <Text style={{ marginTop: 10 }}>Thank you,</Text>
          <Text>{data.company.name}</Text>
        </View>
      </Page>
    </Document>
  );
}
