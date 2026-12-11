"use client";

import { cn } from "@/lib/utils";
import React from "react";

interface GlassPanelProps extends React.HTMLAttributes<HTMLDivElement> {
  elevated?: boolean;
}

export function GlassPanel({
  elevated = false,
  className,
  children,
  ...props
}: GlassPanelProps) {
  return (
    <div
      className={cn(
        elevated ? "glass-panel-elevated" : "glass-panel",
        "rounded-2xl transition-colors duration-300",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}
