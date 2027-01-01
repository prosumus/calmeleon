"use client";

import type { AddressResult, FoundAddress } from "@calmeleon/db";
import { Button } from "@heroui/react";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";

import type { ActionState } from "../action.ts";
import { lookUpAddressAction } from "./actions.ts";

/** Looks up the address in the form around it at Google, and lets people choose what was meant. */
export function AddressLookup({
  onChoose,
}: {
  onChoose: (found: FoundAddress, form: FormData) => void;
}) {
  const t = useTranslations("admin.address.lookup");
  const tErrors = useTranslations("admin.actionErrors");
  const inside = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<ActionState<AddressResult>>();
  const [isPending, startTransition] = useTransition();

  const readForm = () => new FormData(inside.current!.closest("form")!);
  const lookUp = () => startTransition(async () => setState(await lookUpAddressAction(readForm())));
  const choose = (found: FoundAddress) => {
    onChoose(found, readForm());
    setState(undefined);
  };
  const result = state?.result;
  return (
    <div ref={inside} className="grid w-full max-w-2xl justify-items-start gap-2">
      <Button variant="secondary" isPending={isPending} onPress={lookUp}>
        {t("submit")}
      </Button>
      <div role="status" className="grid gap-2">
        {isPending && <p>{t("running")}</p>}
        {!isPending && state?.error && <p className="text-danger">{tErrors(state.error)}</p>}
        {!isPending && result && !result.ok && (
          <p className="text-danger">{t(`errors.${errorOf(result.error)}`)}</p>
        )}
        {!isPending && result?.ok && result.found.length === 0 && <p>{t("nothing")}</p>}
        {!isPending && result?.ok && result.found.length > 0 && (
          <>
            <p>{t("found")}</p>
            <ul className="grid gap-2">
              {result.found.map((found) => (
                <li key={found.googlePlaceId} className="flex flex-wrap items-center gap-3">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="h-auto min-h-8 py-1 text-left whitespace-normal"
                    onPress={() => choose(found)}
                  >
                    {t("choose", { address: found.label })}
                  </Button>
                  {found.isPartial && <span className="text-muted">{t("partial")}</span>}
                </li>
              ))}
            </ul>
            {/* Google asks for its name next to its results, unchanged. */}
            <p translate="no">{t("attribution")}</p>
          </>
        )}
      </div>
    </div>
  );
}

const codes = ["network", "refused", "quota", "no-answer"] as const;
const errorOf = (error: string) =>
  codes.find((code) => error.startsWith(`${code}:`)) ?? "unexpected";
