"use client";

import React from "react";
import EmptyState from "@/components/common/EmptyState";
import { MembersIcon } from "@/components/icons";

interface Props {
  searching: boolean;
}

export default function MembersEmptyState({ searching }: Props) {
  return (
    <EmptyState
      illustration={<MembersIcon width={72} height={72} />}
      title={searching ? "No members found" : "No members yet"}
      body={
        searching
          ? "No members match your search or filters."
          : "When people join this server, they’ll show up here."
      }
    />
  );
}
