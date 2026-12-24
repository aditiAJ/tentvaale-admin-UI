// Run with `npm test`. Node's own test runner reads the TypeScript module directly.
import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultAccept, supplierPdfData } from "./outsourcing.ts";

const quotation = {
  docNumber: "OQ-0007",
  supplierName: "Shree Tents",
  supplierContact: "Ramesh",
  supplierPhone: "98250 00000",
  supplierEmail: "quotes@shree.example",
  neededFrom: "2027-03-11",
  neededTo: "2027-03-13",
  deliveryAddress: "Main Yard, Nizampura, Vadodara",
  notes: "Before 9 am",
  items: [{ requestedQty: 7, sizeLabel: "Beam 20 ft", structuralUse: "Beam along the length", supplierRate: 120 }],
  createdAt: "2027-02-01T10:00:00Z",
  // Fields a careless caller might pass along: the PDF must never print them.
  customerName: "Mrs Customer",
  quotationNumber: "QT-0099",
};

test("the supplier PDF carries the request, the days and the items, from our company", () => {
  const data = supplierPdfData(quotation, {
    name: "Tentvaale Decor",
    addressLine: "Nizampura",
    city: "Vadodara",
    state: "Gujarat",
    postalCode: "390024",
    primaryPhone: "+91 87809 83664",
    publicEmail: "hello@example.com",
  });
  assert.equal(data.company.address, "Nizampura, Vadodara, Gujarat 390024");
  assert.equal(data.needed, "11 Mar 2027 to 13 Mar 2027");
  assert.equal(data.date, "1 Feb 2027");
  assert.deepEqual(data.items, [{ quantity: 7, item: "Beam 20 ft", use: "Beam along the length" }]);
  assert.equal(data.supplier.name, "Shree Tents");
});

test("nothing about the customer or money reaches the supplier PDF", () => {
  const printed = JSON.stringify(supplierPdfData(quotation, null));
  assert.ok(!printed.includes("Mrs Customer"));
  assert.ok(!printed.includes("QT-0099"));
  assert.ok(!printed.includes("120"));
  assert.equal(supplierPdfData(quotation, null).company.name, "Our company");
});

test("accept what was offered, but never more than is still open", () => {
  assert.equal(defaultAccept({ offeredQty: 5, openShortage: 7 }), 5);
  assert.equal(defaultAccept({ offeredQty: 9, openShortage: 7 }), 7);
  assert.equal(defaultAccept({ offeredQty: null, openShortage: 7 }), 0);
});
