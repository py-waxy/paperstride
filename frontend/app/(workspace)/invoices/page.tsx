import { redirect } from "next/navigation";

export default async function OldInvoicesPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (value !== undefined) {
      for (const item of Array.isArray(value) ? value : [value]) query.append(key, item);
    }
  }
  redirect(query.size ? `/data?${query}` : "/data");
}
