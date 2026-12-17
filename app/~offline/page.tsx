import { buttonVariants } from "@/components/ui/button"

export default function OfflinePage() {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-6 px-4 text-center">
      <h1 className="text-3xl font-bold">This page needs internet</h1>
      <p className="text-lg text-muted-foreground">You can still scout matches and open saved QR codes.</p>
      {/* A plain link: a full page load is served from the device. */}
      <a href="/match-scout" className={buttonVariants({ size: "lg" })}>
        Match Scout &amp; saved QR codes
      </a>
    </div>
  )
}
