"use client";

import { Checkbox, Row } from "@once-ui-system/core";
import { useState } from "react";
import type { Permissions } from "../workspace-api";

export const defaultPermissions: Permissions = {
  can_submit: true, can_review: true, can_read_records: true, can_manage: false,
};

export function usePermissions(initial: Permissions = defaultPermissions) {
  const [permissions, setPermissions] = useState(initial);
  return { permissions, setPermissions };
}

export function PermissionChoices({ value, onChange, includeManager = false }: {
  value: Permissions;
  onChange: (value: Permissions) => void;
  includeManager?: boolean;
}) {
  const options = [
    ["can_submit", "Upload documents"],
    ["can_review", "Verify documents"],
    ["can_read_records", "Read verified records"],
    ["can_manage", "Manage document types"],
  ] as const;
  return <Row wrap gap="12" role="group" aria-label="Workspace permissions">
    {options.filter(([key]) => includeManager || key !== "can_manage").map(([key, label]) =>
      <Checkbox key={key} label={label} checked={value[key]}
        onCheckedChange={checked => onChange({ ...value, [key]: checked })} />)}
  </Row>;
}
