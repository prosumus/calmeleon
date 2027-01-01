"use client";

import { Button, Input, Label, Link, Modal, TextField } from "@heroui/react";
import { useTranslations } from "next-intl";
import { useState } from "react";

interface SubscribeDialogProps {
  /** The current filter as the query of a link; empty without a filter. */
  filterQuery: string;
  calendars: { slug: string; name: string; unit: string }[];
}

/** A button that shows the ICS links: one for the current filter and the published calendars. */
export function SubscribeDialog({ filterQuery, calendars }: SubscribeDialogProps) {
  const t = useTranslations("calendar.subscribe");
  return (
    <Modal>
      <Button>{t("open")}</Button>
      <Modal.Backdrop>
        <Modal.Container scroll="inside">
          <Modal.Dialog>
            <Modal.CloseTrigger aria-label={t("close")} />
            <Modal.Header>
              <Modal.Heading>{t("title")}</Modal.Heading>
            </Modal.Header>
            <Modal.Body className="grid gap-6">
              <p>{t("description")}</p>
              <FeedLinks filterQuery={filterQuery} calendars={calendars} />
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}

function FeedLinks({ filterQuery, calendars }: SubscribeDialogProps) {
  const t = useTranslations("calendar.subscribe");
  const [message, setMessage] = useState("");

  const copy = async (name: string, address: string) => {
    // Browsers have no clipboard for pages without HTTPS.
    const clipboard = navigator.clipboard as Clipboard | undefined;
    const isCopied = await clipboard?.writeText(address).then(
      () => true,
      () => false,
    );
    setMessage(isCopied ? t("copied", { name }) : t("notCopied"));
  };
  const ownName = filterQuery === "" ? t("everything") : t("filtered");
  return (
    <>
      <FeedLink
        name={ownName}
        path={`/feeds/events.ics${filterQuery && `?${filterQuery}`}`}
        onCopy={copy}
      />
      {calendars.length > 0 && (
        <section className="grid gap-4">
          <h3 className="font-semibold">{t("published")}</h3>
          {calendars.map(({ slug, name, unit }) => (
            <FeedLink
              key={slug}
              name={name}
              note={t("by", { unit })}
              path={`/feeds/${slug}.ics`}
              onCopy={copy}
            />
          ))}
        </section>
      )}
      <p role="status">{message}</p>
    </>
  );
}

interface FeedLinkProps {
  name: string;
  note?: string;
  path: string;
  onCopy: (name: string, address: string) => Promise<void>;
}

function FeedLink({ name, note, path, onCopy }: FeedLinkProps) {
  const t = useTranslations("calendar.subscribe");
  // The dialog only exists in the browser, which knows the public address of the website.
  const address = new URL(path, window.location.origin).href;
  return (
    <div className="grid gap-2">
      <TextField value={address} isReadOnly fullWidth aria-label={t("address", { name })}>
        <Label>{name}</Label>
        <Input onFocus={(event) => event.currentTarget.select()} />
      </TextField>
      {note !== undefined && <p className="text-muted">{note}</p>}
      <div className="flex flex-wrap items-center gap-4">
        <Button
          size="sm"
          variant="secondary"
          aria-label={t("copyLabel", { name })}
          onPress={() => void onCopy(name, address)}
        >
          {t("copy")}
        </Button>
        <Link href={address.replace(/^https?:/, "webcal:")} aria-label={t("addLabel", { name })}>
          {t("add")}
        </Link>
      </div>
    </div>
  );
}
