/**
 * backend/src/scripts/migrate-db.ts
 * One-shot migration: copies every document from the old cluster to the new one.
 * Run: cd backend && npx ts-node --project tsconfig.json src/scripts/migrate-db.ts
 */

import mongoose, { Connection } from 'mongoose';

const OLD_URI =
  'mongodb+srv://Pranay_04:Zakuro14@cluster0.eon9dch.mongodb.net/placeprep?retryWrites=true&w=majority&appName=Cluster0';

const NEW_URI =
  'mongodb+srv://claudesub143_db_user:0pegrwcZ03mUW6xV@cluster0.qm6fqfg.mongodb.net/placeprep?retryWrites=true&w=majority&appName=Cluster0';

const COLLECTIONS = [
  'users',
  'student_profiles',
  'faculty_profiles',
  'companies',
  'questions',
  'question_completions',
  'session_bookings',
  'doubt_threads',
  'user_roadmaps',
  'notifications',
  'messages',
  'placement_records',
  'interview_experiences',
  'skills',
  'topics',
  'curriculum_topics',
  'faculty_invites',
];

async function openConnection(uri: string, label: string): Promise<Connection> {
  const conn = await mongoose.createConnection(uri, {
    bufferCommands: false,
    serverSelectionTimeoutMS: 10000,
    family: 4,
  }).asPromise();
  console.log(`Connected to ${label}`);
  return conn;
}

async function migrateCollection(
  oldConn: Connection,
  newConn: Connection,
  name: string,
): Promise<void> {
  const oldCol = oldConn.collection(name);
  const newCol = newConn.collection(name);

  const count = await oldCol.countDocuments();
  if (count === 0) {
    console.log(`  ${name}: 0 documents — skipping`);
    return;
  }

  const docs = await oldCol.find({}).toArray();

  // Insert in batches of 500 to avoid memory issues on large collections
  const BATCH = 500;
  let inserted = 0;
  for (let i = 0; i < docs.length; i += BATCH) {
    const batch = docs.slice(i, i + BATCH);
    await newCol.insertMany(batch, { ordered: false }).catch((err: any) => {
      // E11000 = duplicate key — already migrated, safe to ignore
      if (err.code !== 11000 && err.name !== 'BulkWriteError') throw err;
    });
    inserted += batch.length;
  }
  console.log(`  ${name}: ${inserted} / ${count} documents copied`);
}

async function main(): Promise<void> {
  console.log('\nPlacePrep DB Migration\n======================');

  const [oldConn, newConn] = await Promise.all([
    openConnection(OLD_URI, 'OLD cluster (Pranay_04)'),
    openConnection(NEW_URI, 'NEW cluster (claudesub143_db_user)'),
  ]);

  // Discover any extra collections in the old DB not in our list
  const existingCollections = await oldConn.db!
    .listCollections()
    .toArray()
    .then((cols) => cols.map((c) => c.name));

  const allCollections = Array.from(
    new Set([...COLLECTIONS, ...existingCollections]),
  );

  console.log(`\nMigrating ${allCollections.length} collections...\n`);

  for (const col of allCollections) {
    try {
      await migrateCollection(oldConn, newConn, col);
    } catch (err) {
      console.error(`  ${col}: ERROR —`, err);
    }
  }

  await oldConn.close();
  await newConn.close();
  console.log('\nMigration complete.');
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
