"use client";

import React from "react";
import EmptyState from "@/components/common/EmptyState";
import { BanHammerEmptyArt } from "@/components/icons";

/**
 * "NO BANS" empty state for the Server Settings → Bans list. Title + body
 * copy are short functional UI strings supplied by the project spec.
 */
export default function BansEmptyState() {
  return (
    <EmptyState
      illustration={<BanHammerEmptyArt width={200} height={166} />}
      title="No bans"
      body={
        <>
          You haven&apos;t banned anybody… but if and when you must, do not
          hesitate!
        </>
      }
    />
  );
}
