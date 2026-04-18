import 'dotenv/config';
import { getPayload } from 'payload';
import config from '../payload.config';
import { actions } from '../utils/const';

const { SUPER } = process.env;
const [email, password] = SUPER?.split(',') || [];

const seed = async () => {
  console.log('--- Database Seed Started ---');
  
  const payload = await getPayload({ config });

  // 1. Reset Database (Optional, use with caution)
  // console.log('Clearing existing permissions, roles, and users...');
  // await payload.delete({ collection: 'users', where: { id: { exists: true } } });
  // await payload.delete({ collection: 'roles', where: { id: { exists: true } } });
  // await payload.delete({ collection: 'permissions', where: { id: { exists: true } } });

  // 2. Identify Collections
  const collectionSlugs = payload.config.collections
    .map((c: any) => c.slug)
    .filter((slug: string) => !slug.startsWith('payload-'));

  const toTitleCase = (slug: string) =>
    slug
      .split(/[-_ ]+/)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
      .join(' ');

  // 3. Generate Permissions Matrix
  console.log('Generating permission matrix...');
  const permissionDocuments: any[] = [];
  for (const slug of collectionSlugs) {
    for (const action of actions) {
      const value = `${slug}:${action}`;
      const title = `${toTitleCase(slug)} ${toTitleCase(action)}`;

      // Check if permission already exists
      const existing = await payload.find({
        collection: 'permissions',
        where: {
          value: {
            equals: value,
          },
        },
      });

      if (existing.docs.length === 0) {
        const newPermission = await payload.create({
          collection: 'permissions',
          data: {
            title,
            value,
          },
        });
        permissionDocuments.push(newPermission);
      } else {
        permissionDocuments.push(existing.docs[0]);
      }
    }
  }

  const allPermissionIds = permissionDocuments.map((p) => p.id);
  const adminReadPermissionIds = permissionDocuments
    .filter((p) => p.value.endsWith(':admin') || p.value.endsWith(':read'))
    .map((p) => p.id);
  const readOnlyPermissionIds = permissionDocuments
    .filter((p) => p.value.endsWith(':read'))
    .map((p) => p.id);

  // 4. Create Roles
  console.log('Creating roles (Super Admin, admin-user, frontend-user)...');
  const roles = [
    { title: 'Super Admin', slug: 'super-admin', permissions: allPermissionIds },
    { title: 'Admin User', slug: 'admin-user', permissions: adminReadPermissionIds },
    { title: 'Frontend User', slug: 'frontend-user', permissions: readOnlyPermissionIds },
  ];

  const roleMap: Record<string, number> = {};
  for (const roleData of roles) {
    const existingRole = await payload.find({
      collection: 'roles',
      where: {
        slug: {
          equals: roleData.slug,
        },
      },
    });

    if (existingRole.docs.length === 0) {
      const role = await payload.create({
        collection: 'roles',
        data: {
          title: roleData.title,
          slug: roleData.slug,
          permissions: roleData.permissions,
        },
      });
      roleMap[roleData.slug] = role.id as number;
    } else {
      roleMap[roleData.slug] = existingRole.docs[0].id as number;
    }
  }

  console.log(`Checking for Super Admin user: ${email}...`);
  const existingUser = await payload.find({
    collection: 'users',
    where: {
      email: {
        equals: email,
      },
    },
  });

  if (existingUser.docs.length === 0) {
    await payload.create({
      collection: 'users',
      data: {
        email,
        password,
        role: [roleMap['super-admin']],
      },
    });
    console.log(`Super Admin user created.`);
  } else {
    console.log(`Super Admin user already exists.`);
  }

  console.log('--- Seed Completed Successfully ---');
  process.exit(0);
};

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
