/*
 * RatnaOS Backend — first-admin seed script
 * -----------------------------------------
 * Idempotently provisions the default shop and the first privileged user so a
 * fresh production deployment has a usable login without self-registration
 * (which is restricted to non-privileged roles by design).
 *
 * Usage:
 *   node scripts/seed.js --username admin --password '<strong-pass>' \
 *        [--role owner] [--name 'Ratna Admin'] [--email admin@ratnaos.com]
 *
 * Env (from .env or process):
 *   DATABASE_URL   required — Postgres connection string
 *
 * The password is read from --password or the SEED_PASSWORD env var. It is
 * never logged. must_change_password is forced true so the operator rotates
 * it on first login.
 */

import dotenv from 'dotenv';
import argon2 from 'argon2';
import { connectDb, disconnectDb, runMigrations } from '../src/config/db.js';
import { ShopModel } from '../src/models/shop.js';
import { UserModel } from '../src/models/user.js';
import { DEFAULT_SHOP_ID } from '../src/routes/auth.js';

dotenv.config();

const ARGON2ID_PARAMS = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        out[key] = true;
      } else {
        out[key] = next;
        i += 1;
      }
    }
  }
  return out;
}

const PRIVILEGED_ROLES = new Set(['super_admin', 'owner', 'admin']);

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const username = args.username;
  const password = args.password || process.env.SEED_PASSWORD;
  const role = args.role || 'owner';
  const name = args.name || 'Ratna Admin';
  const email = args.email || null;

  if (!username || !password) {
    console.error('Usage: node scripts/seed.js --username <u> --password <p> [--role owner|admin|super_admin] [--name <n>] [--email <e>]');
    console.error('   or: SEED_PASSWORD=<p> node scripts/seed.js --username <u>');
    process.exit(2);
  }
  if (password.length < 8) {
    console.error('Password must be at least 8 characters.');
    process.exit(2);
  }
  if (!PRIVILEGED_ROLES.has(role)) {
    console.error(`Refusing to seed privileged user with role "${role}". Use one of: ${[...PRIVILEGED_ROLES].join(', ')}.`);
    process.exit(2);
  }
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is not set. Configure it in .env before seeding.');
    process.exit(2);
  }

  await connectDb();
  try {
    await runMigrations();

    let shop = await ShopModel.findById(DEFAULT_SHOP_ID);
    if (!shop) {
      shop = await ShopModel.create({
        id: DEFAULT_SHOP_ID,
        name: 'RatnaOS Jewellery',
        slug: 'ratnaos',
        currency: 'NPR',
        country: 'NP',
        tax_rate: 13,
        tax_label: 'VAT',
        weight_unit: 'tola',
        calendar: 'bs',
        vat_number: '',
        settings: {},
      });
      console.log(`Created default shop (${DEFAULT_SHOP_ID}).`);
    } else {
      console.log(`Default shop already exists (${DEFAULT_SHOP_ID}).`);
    }

    const existing = await UserModel.findByUsername(DEFAULT_SHOP_ID, username);
    if (existing) {
      console.log(`User "${username}" already exists; nothing to do.`);
      return;
    }

    const passwordHash = await argon2.hash(password, ARGON2ID_PARAMS);
    await UserModel.create({
      username,
      passwordHash,
      name,
      email,
      role,
      shop_id: DEFAULT_SHOP_ID,
      active: true,
      mustChangePassword: true,
    });

    console.log(`Seeded ${role} user "${username}" for shop ${DEFAULT_SHOP_ID}.`);
    console.log('Set must_change_password=true — rotate the password on first login.');
  } finally {
    await disconnectDb();
  }
}

main().catch((err) => {
  console.error('Seed failed:', err.message);
  process.exit(1);
});