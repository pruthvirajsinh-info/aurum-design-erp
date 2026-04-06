'use client';

import React, { useEffect, useState, useRef } from 'react';
import { useField } from '@payloadcms/ui';
import { actions, collectionSlugs } from '../utils/const';

// Define the structure of a Permission document
interface Permission {
  id: string;
  title: string;
  value: string;
}

// A helper component to handle the indeterminate state of a checkbox
const IndeterminateCheckbox: React.FC<
  React.InputHTMLAttributes<HTMLInputElement> & { indeterminate?: boolean }
> = ({ indeterminate, ...rest }) => {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (ref.current) {
      ref.current.indeterminate = !!indeterminate;
    }
  }, [indeterminate]);

  return <input type="checkbox" ref={ref} {...rest} style={{ cursor: 'pointer', ...rest.style }} />;
};

export const PermissionsTable: React.FC<{ path?: string }> = ({ path }) => {
  const fieldPath = path || 'permissions';
  const { value: selectedIds, setValue } = useField<string[]>({ path: fieldPath });
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [loading, setLoading] = useState(true);

  // Fetch all permissions on mount to get their IDs
  useEffect(() => {
    const fetchPermissions = async () => {
      try {
        const response = await fetch('/api/permissions?limit=0&depth=0');
        const data = await response.json();
        if (data.docs) setPermissions(data.docs);
      } catch (error) {
        console.error('Failed to fetch permissions:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchPermissions();
  }, []);

  // Helper to get permission ID for a specific collection and action
  const getPermissionId = (collection: string, action: string) => {
    const targetValue = `${collection}:${action}`;
    return permissions.find((p) => p.value === targetValue)?.id;
  };

  const handleCheckboxChange = (collection: string, action: string, checked: boolean) => {
    const currentIds = selectedIds || [];
    let newIds = [...currentIds];
    const id = getPermissionId(collection, action);

    if (id) {
      if (checked && !newIds.includes(id)) {
        newIds.push(id);
      } else if (!checked) {
        newIds = newIds.filter((existingId) => existingId !== id);
      }
    }
    setValue(newIds);
  };

  // Toggle row or column (select all vs clear all)
  const bulkToggle = (ids: string[], currentChecked: boolean) => {
    const currentIds = selectedIds || [];
    if (currentChecked) {
      setValue(currentIds.filter((id) => !ids.includes(id)));
    } else {
      setValue(Array.from(new Set([...currentIds, ...ids])));
    }
  };

  // Determine if a row is fully selected vs some-selected
  const getRowState = (collection: string) => {
    const currentIds = selectedIds || [];
    const rowIds = actions
      .map((action) => getPermissionId(collection, action))
      .filter((id): id is string => !!id);

    const checkedCount = rowIds.filter((id) => currentIds.includes(id)).length;
    return {
      checked: checkedCount === rowIds.length && rowIds.length > 0,
      indeterminate: checkedCount > 0 && checkedCount < rowIds.length,
      allIds: rowIds,
    };
  };

  // Determine if a column is fully selected vs some-selected
  const getColumnState = (action: string) => {
    const currentIds = selectedIds || [];
    const colIds = collectionSlugs
      .map((slug) => getPermissionId(slug, action))
      .filter((id): id is string => !!id);

    const checkedCount = colIds.filter((id) => currentIds.includes(id)).length;
    return {
      checked: checkedCount === colIds.length && colIds.length > 0,
      indeterminate: checkedCount > 0 && checkedCount < colIds.length,
      allIds: colIds,
    };
  };

  if (loading) return <div>Loading permissions grid...</div>;

  return (
    <div className="permissions-table-container" style={{ marginTop: '20px' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '10px',
        }}
      >
        <label className="field-label" style={{ margin: 0 }}>
          Permissions Grid
        </label>
        <div style={{ display: 'flex', gap: '10px' }}>
          <button
            type="button"
            onClick={() => setValue(permissions.map((p) => p.id))}
            style={{
              padding: '4px 8px',
              fontSize: '12px',
              cursor: 'pointer',
              backgroundColor: 'var(--theme-elevation-100)',
              border: '1px solid var(--theme-elevation-200)',
              borderRadius: '4px',
            }}
          >
            Select All
          </button>
          <button
            type="button"
            onClick={() => setValue([])}
            style={{
              padding: '4px 8px',
              fontSize: '12px',
              cursor: 'pointer',
              backgroundColor: 'var(--theme-elevation-100)',
              border: '1px solid var(--theme-elevation-200)',
              borderRadius: '4px',
            }}
          >
            Select None
          </button>
        </div>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table
          className="permissions-table"
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            fontSize: '14px',
            backgroundColor: 'var(--theme-bg)',
            border: '1px solid var(--theme-elevation-100)',
          }}
        >
          <thead>
            <tr>
              <th
                style={{
                  textAlign: 'left',
                  padding: '10px',
                  borderBottom: '2px solid var(--theme-elevation-200)',
                  backgroundColor: 'var(--theme-elevation-100)',
                }}
              >
                Collection
              </th>
              {actions.map((action) => {
                const state = getColumnState(action);
                return (
                  <th
                    key={action}
                    title={`Toggle all ${action} permissions`}
                    style={{
                      textAlign: 'center',
                      padding: '10px',
                      borderBottom: '2px solid var(--theme-elevation-200)',
                      backgroundColor: 'var(--theme-elevation-100)',
                      textTransform: 'capitalize',
                      userSelect: 'none',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}>
                      <IndeterminateCheckbox
                        checked={state.checked}
                        indeterminate={state.indeterminate}
                        onChange={() => bulkToggle(state.allIds, state.checked)}
                      />
                      <span onClick={() => bulkToggle(state.allIds, state.checked)} style={{ cursor: 'pointer' }}>
                        {action}
                      </span>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {collectionSlugs.map((collection) => {
              const state = getRowState(collection);
              return (
                <tr key={collection} style={{ borderBottom: '1px solid var(--theme-elevation-100)' }}>
                  <td
                    title={`Toggle all ${collection} permissions`}
                    style={{
                      padding: '10px',
                      fontWeight: 'bold',
                      textTransform: 'capitalize',
                      backgroundColor: 'var(--theme-elevation-50)',
                      userSelect: 'none',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <IndeterminateCheckbox
                        checked={state.checked}
                        indeterminate={state.indeterminate}
                        onChange={() => bulkToggle(state.allIds, state.checked)}
                      />
                      <span onClick={() => bulkToggle(state.allIds, state.checked)} style={{ cursor: 'pointer' }}>
                        {collection}
                      </span>
                    </div>
                  </td>
                  {actions.map((action) => {
                    const id = getPermissionId(collection, action);
                    if (!id) {
                      return (
                        <td key={action} style={{ textAlign: 'center', padding: '10px', opacity: 0.3 }}>
                          -
                        </td>
                      );
                    }
                    return (
                      <td key={action} style={{ textAlign: 'center', padding: '10px' }}>
                        <input
                          type="checkbox"
                          checked={selectedIds?.includes(id) || false}
                          onChange={(e) => handleCheckboxChange(collection, action, e.target.checked)}
                          style={{
                            width: '18px',
                            height: '18px',
                            cursor: 'pointer',
                          }}
                        />
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
