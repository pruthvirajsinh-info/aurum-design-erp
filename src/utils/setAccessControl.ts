import { User } from '@/payload-types';

export const setAccessControl = (
  user: User | null | undefined,
  requiredPermission: string,
): any => {
  if (!user?.role) return false;

  const requiredPermissionParts = requiredPermission.split(':');
  const collectionPart = requiredPermissionParts[0];
  const actionPart = requiredPermissionParts[1];

  const allPermissions = (user.role as any[]).flatMap((role: any) =>
    role.permissions?.map((p: any) => (typeof p === 'string' ? p : p.value)),
  );

  if (allPermissions.includes(requiredPermission)) {
    return true;
  }

  return false;
};
