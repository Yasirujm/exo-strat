"use client";

import type { ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useCommittedText } from "./useCommittedText";

type Commit = { value: string; onCommit: (value: string) => void };

/** <Input> that commits to the store after a typing pause / on blur (see useCommittedText). */
export function CommittedInput({ value, onCommit, ...props }: Commit & Omit<ComponentProps<typeof Input>, "value" | "onChange" | "onBlur">) {
  return <Input {...props} {...useCommittedText(value, onCommit)} />;
}

/** <Textarea> that commits to the store after a typing pause / on blur (see useCommittedText). */
export function CommittedTextarea({ value, onCommit, ...props }: Commit & Omit<ComponentProps<typeof Textarea>, "value" | "onChange" | "onBlur">) {
  return <Textarea {...props} {...useCommittedText(value, onCommit)} />;
}
