"use client";

import { createContext } from "react";
import type { Role } from "./workspace-api";

export const WorkspaceRole = createContext<Role | null>(null);
