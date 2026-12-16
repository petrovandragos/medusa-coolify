import { Button, Container, Heading, Text, Textarea, toast } from "@medusajs/ui"
import { useState } from "react"
import { metadataText, specLinksPayload } from "../lib/spec-links"

type SpecLinksEditorProps = {
  metadata: Record<string, unknown> | null | undefined
  saveUrl: string
}

const SpecLinksEditor = ({ metadata, saveUrl }: SpecLinksEditorProps) => {
  const source = metadata ?? {}
  const [specificatii, setSpecificatii] = useState(metadataText(source.specificatii))
  const [linkuri, setLinkuri] = useState(metadataText(source.linkuri))
  const [saving, setSaving] = useState(false)

  const dirty =
    specificatii !== metadataText(source.specificatii) || linkuri !== metadataText(source.linkuri)

  const save = async () => {
    setSaving(true)
    try {
      const res = await fetch(saveUrl, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          metadata: specLinksPayload(source, specificatii, linkuri),
        }),
      })
      if (!res.ok) throw new Error("save failed")
      toast.success("Specificațiile au fost salvate.")
    } catch {
      toast.error("Nu am putut salva specificațiile.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h2">Specificații tehnice și linkuri</Heading>
        <Button size="small" onClick={save} disabled={!dirty || saving} isLoading={saving}>
          Salvează
        </Button>
      </div>
      <div className="flex flex-col gap-y-4 px-6 py-4">
        <label className="flex flex-col gap-y-2">
          <Text size="small" weight="plus">
            Specificații (câte una pe rând, ex. Grosime: 0,5 mm)
          </Text>
          <Textarea
            rows={8}
            value={specificatii}
            onChange={(event) => setSpecificatii(event.target.value)}
            className="min-h-[180px]"
          />
        </label>
        <label className="flex flex-col gap-y-2">
          <Text size="small" weight="plus">
            Linkuri (ex. Fișă tehnică: https://...)
          </Text>
          <Textarea
            rows={6}
            value={linkuri}
            onChange={(event) => setLinkuri(event.target.value)}
            className="min-h-[140px]"
          />
        </label>
      </div>
    </Container>
  )
}

export default SpecLinksEditor
