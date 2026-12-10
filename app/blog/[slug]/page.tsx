import { redirect } from "next/navigation";
import { authenticated } from "@/lib/auth";
import { essayNote } from "@/lib/wall";

export const dynamic = "force-dynamic";

/** Old post addresses open the same essay where it now hangs on the wall. */
export default async function PostPage(props: PageProps<"/blog/[slug]">) {
  const { slug } = await props.params;
  if (!(await authenticated())) redirect(`/?next=blog/${slug}`);
  let id: string | null = null;
  try {
    if (/^[a-z0-9-]+$/.test(slug)) id = await essayNote(slug);
  } catch {
    // The wall itself reports when it cannot be reached.
  }
  redirect(id ? `/wand?n=${id}` : "/wand");
}
