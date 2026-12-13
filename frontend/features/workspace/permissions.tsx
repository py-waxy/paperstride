"use client";

import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import type { Permissions } from "@/lib/api/types";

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
  return (
    <div className="flex flex-wrap gap-3" role="group" aria-label="Workspace permissions">
      {options.filter(([key]) => includeManager || key !== "can_manage").map(([key, label]) => (
        <Label key={key} className="flex items-center gap-2 font-normal">
          <Checkbox
            checked={value[key]}
            onCheckedChange={checked => onChange({ ...value, [key]: checked === true })}
          />
          {label}
        </Label>
      ))}
    </div>
  );
}
