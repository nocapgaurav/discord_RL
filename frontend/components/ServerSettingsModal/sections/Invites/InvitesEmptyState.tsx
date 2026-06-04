"use client";

import React from "react";
import EmptyState from "@/components/common/EmptyState";
import { PaperPlaneEmptyArt } from "@/components/icons";

/**
 * Server Settings → Invites empty state — the paper-plane "NO INVITES YET"
 * placeholder shown when a guild has no active invite links.
 */
export default function InvitesEmptyState() {
  return (
    <EmptyState
      illustration={<PaperPlaneEmptyArt width={200} height={130} />}
      title="NO INVITES YET"
      body={
        <>
          Feeling aimless? Like a paper plane drifting through the skies?
          <br />
          Get some friends in here by creating an invite link!
        </>
      }
    />
  );
}
