import { postgresAdapter } from '@payloadcms/db-postgres';
import { lexicalEditor } from '@payloadcms/richtext-lexical';
import path from 'path';
import { buildConfig } from 'payload';
import { fileURLToPath } from 'url';
import sharp from 'sharp';
import { openapi, swaggerUI } from 'payload-oapi';

import CollectionList from './collections/CollectionList';
import { setOnInit } from './utils/setOnInit';

const filename = fileURLToPath(import.meta.url);
const dirname = path.dirname(filename);

export default buildConfig({
  admin: {
    user: 'users',
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  onInit: setOnInit,
  collections: CollectionList,
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: postgresAdapter({
    pool: {
      connectionString: process.env.DATABASE_URL || '',
    },
  }),
  sharp,
  plugins: [
    openapi({
      openapiVersion: '3.1',
      metadata: {
        title: 'Aurum Design ERP API',
        description:
          'REST API for HR, Attendance, Payroll, Project Management, and Billing modules',
        version: '1.0.0',
      },
    }),
    swaggerUI({}),
  ],
});
