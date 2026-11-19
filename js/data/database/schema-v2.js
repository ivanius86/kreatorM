(function (root) {
  "use strict";
  const namespace = root.MentorIndexedDB = root.MentorIndexedDB || {};
  if (!namespace.SchemaV1) throw new Error("IndexedDB schema v1 must load before v2.");
  const stores = Object.freeze({
    ...namespace.SchemaV1.stores,
    journals: "id,updatedAt,categoryId",
    journalDocuments: "id,&journalId,updatedAt"
  });
  namespace.SchemaV2 = Object.freeze({
    databaseName: namespace.SchemaV1.databaseName,
    structuralVersion: 2,
    dataVersion: 1,
    stores,
    storeNames: Object.freeze(Object.keys(stores))
  });
  namespace.CurrentSchema = namespace.SchemaV2;
})(typeof window !== "undefined" ? window : globalThis);
