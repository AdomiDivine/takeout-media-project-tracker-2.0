import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Sidebar from "@/components/layout/Sidebar";
import TopNav from "@/components/layout/TopNav";
import OnboardingPrompt from "@/components/layout/OnboardingPrompt";
import type { User, Project, Brand } from "@/types";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();

  const { data: { user: authUser } } = await supabase.auth.getUser();
  if (!authUser) redirect("/login");

  const { data: user } = await supabase
    .from("users")
    .select("*")
    .eq("id", authUser.id)
    .single();

  if (!user) redirect("/login");

  const [{ data: brands }, { data: projects }, genderRes] = await Promise.all([
    supabase.from("brands").select("*").order("name"),
    supabase.from("projects").select("*").eq("status", "active").order("name"),
    // Members only: have they given their gender yet? (errors if migration 030 not run: then skip)
    user.role === "member"
      ? supabase.from("user_private").select("gender").eq("user_id", authUser.id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  const askGender = user.role === "member" && !genderRes.error && !genderRes.data?.gender;
  // Members not yet placed in an SBU (only once migration 033 has added the column)
  const askSbu = user.role === "member" && "brand_id" in user && !user.brand_id;
  if (genderRes.error) {
    // Shows in Vercel logs: usually means migration 030 is not run, or the table is not granted to the API
    console.error("[gender prompt] could not read user_private:", genderRes.error.message);
  }

  return (
    <div className="flex h-screen bg-background overflow-hidden">
      <Sidebar
        user={user as User}
        brands={(brands ?? []) as Brand[]}
        projects={(projects ?? []) as Project[]}
      />
      <div className="flex-1 flex flex-col ml-56 overflow-hidden">
        <TopNav user={user as User} />
        <main className="flex-1 overflow-y-auto p-6">
          {children}
        </main>
        {(askSbu || askGender) && <OnboardingPrompt askSbu={askSbu} askGender={askGender} />}
      </div>
    </div>
  );
}
