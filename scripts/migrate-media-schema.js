const { isDeepStrictEqual } = require("node:util");
const { closeDb, getDb } = require("../api/_lib/db");
const { requireMongoConfig, readServerEnv } = require("../api/_lib/env");
const { COLLECTION_SCHEMAS } = require("../api/_lib/collection-schemas");
const { INDEXES, ensureCollection } = require("./create-indexes");

const MEDIA_COLLECTIONS = [
  "gallery_photos",
  "media_uploads",
  "media_cleanup",
  "media_audit",
];

function parseArgs(args) {
  const databaseArg = args.find(argument => argument.startsWith("--confirm-db="));
  const galleryLocationOnly = args.includes("--gallery-location-only");
  const confirmProduction = args.includes("--confirm-production");
  if (confirmProduction && !galleryLocationOnly) {
    throw new Error("--confirm-production is only used for the gallery metadata migration.");
  }
  if (args.includes("--dry-run") && args.includes("--apply")) {
    throw new Error("Choose either --dry-run or --apply.");
  }
  return {
    apply: args.includes("--apply"),
    confirmedDatabase: databaseArg?.slice("--confirm-db=".length),
    galleryLocationOnly,
    confirmProduction,
  };
}

async function updateExistingValidator(db, name) {
  const [existing] = await db.listCollections({ name }, { nameOnly: false }).toArray();
  if (!existing) return false;
  await db.command({
    collMod: name,
    validator: { $jsonSchema: COLLECTION_SCHEMAS[name] },
    validationLevel: "strict",
    validationAction: "error",
  });
  return true;
}

async function updateGalleryMetadataValidator(db) {
  const name = "gallery_photos";
  const [existing] = await db.listCollections({ name }, { nameOnly: false }).toArray();
  if (!existing) throw new Error(`Required collection is missing: ${name}`);

  const currentValidator = existing.options?.validator;
  const currentSchema = currentValidator?.$jsonSchema;
  if (!currentValidator || !currentSchema || !currentSchema.properties) {
    throw new Error(`Collection schema requires review: ${name}`);
  }

  const nextValidator = structuredClone(currentValidator);
  const nextSchema = nextValidator.$jsonSchema;
  for (const property of ["takenAt", "event", "location"]) {
    const expected = COLLECTION_SCHEMAS.gallery_photos.properties[property];
    const current = nextSchema.properties[property];
    if (current !== undefined && !isDeepStrictEqual(current, expected)) {
      throw new Error(`Collection schema requires review: ${name}.${property}`);
    }
    nextSchema.properties[property] = expected;
  }

  if (isDeepStrictEqual(currentValidator, nextValidator)) return [];

  await db.command({
    collMod: name,
    validator: nextValidator,
  });
  return [name];
}

async function setupMediaCollections(db) {
  const createdCollections = [];
  for (const name of MEDIA_COLLECTIONS) {
    if (await ensureCollection(db, name, COLLECTION_SCHEMAS[name])) {
      createdCollections.push(name);
    }
  }
  let indexesEnsured = 0;
  for (const name of MEDIA_COLLECTIONS) {
    const collection = db.collection(name);
    for (const [keys, options] of INDEXES[name]) {
      await collection.createIndex(keys, options);
      indexesEnsured += 1;
    }
  }
  return {
    collectionsEnsured: MEDIA_COLLECTIONS.length,
    collectionsCreated: createdCollections.length,
    indexesEnsured,
  };
}

async function runMigration({
  args = process.argv.slice(2),
  getDatabase = getDb,
  getEnv = readServerEnv,
  getDatabaseName = () => requireMongoConfig().database,
} = {}) {
  const options = parseArgs(args);
  const env = getEnv();
  const database = getDatabaseName();
  if (!options.apply) {
    return {
      mode: "dry-run",
      database,
      environment: env.MONGODB_ENVIRONMENT || "unset",
      collections: options.galleryLocationOnly
        ? ["gallery_photos"]
        : Object.keys(COLLECTION_SCHEMAS),
    };
  }
  if (options.galleryLocationOnly) {
    if (env.MONGODB_ENVIRONMENT !== "production" || !options.confirmProduction) {
      throw new Error("Gallery metadata schema migration requires production confirmation.");
    }
    if (options.confirmedDatabase !== database) {
      throw new Error(`Apply requires --confirm-db=${database}.`);
    }
    const db = await getDatabase();
    const validatorsUpdated = await updateGalleryMetadataValidator(db);
    return { mode: "apply", validatorsUpdated };
  }
  if (env.MONGODB_ENVIRONMENT !== "development") {
    throw new Error("Media schema changes require MONGODB_ENVIRONMENT=development.");
  }
  if (options.confirmedDatabase !== database) {
    throw new Error(`Apply requires --confirm-db=${database}.`);
  }

  const db = await getDatabase();
  const validatorsUpdated = [];
  for (const name of [
    "cards",
    "teachers",
    "gallery_photos",
    "media_uploads",
    "media_audit",
  ]) {
    if (await updateExistingValidator(db, name)) validatorsUpdated.push(name);
  }
  const indexes = await setupMediaCollections(db);
  return { mode: "apply", validatorsUpdated, ...indexes };
}

if (require.main === module) {
  async function main() {
    let failed = false;
    try {
      console.log(JSON.stringify(await runMigration()));
    } catch (error) {
      console.error(error.message.startsWith("Missing required server environment variable:")
        ? error.message
        : "Media schema migration failed or was blocked. No credentials were printed.");
      failed = true;
    }
    try {
      await closeDb();
    } catch {
      console.error("Could not close the database connection cleanly.");
      failed = true;
    }
    if (failed) process.exitCode = 1;
  }
  main();
}

module.exports = {
  MEDIA_COLLECTIONS,
  parseArgs,
  runMigration,
  setupMediaCollections,
  updateGalleryMetadataValidator,
  updateExistingValidator,
};
