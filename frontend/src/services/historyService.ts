import { supabase } from "./supabase";

export interface HistoryInput {
  title: string;
  description?: string;
  status: "scan" | "contact" | "export";
}

export interface HistoryEntry {
  id: string;
  title: string;
  description?: string;
  at: number;
  status: string;
}

function mapHistory(row: any): HistoryEntry {
  return {
    id: row.id,
    title: row.extracted_data?.title ?? "Activity recorded",
    description: row.extracted_data?.description ?? "",
    at: new Date(row.created_at).getTime(),
    status: row.status ?? "other",
  };
}

export async function getHistory(): Promise<HistoryEntry[]> {
  const { data, error } = await supabase
    .from("scan_history")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map(mapHistory);
}

export async function addHistory(entry: HistoryInput): Promise<HistoryEntry> {
  const { data, error } = await supabase
    .from("scan_history")
    .insert({
      extracted_data: {
        title: entry.title,
        description: entry.description ?? "",
      },
      status: entry.status,
    })
    .select()
    .single();
  if (error) throw error;
  return mapHistory(data);
}

export async function deleteAllHistory(): Promise<void> {
  const { error } = await supabase
    .from("scan_history")
    .delete()
    .not("id", "is", null);
  if (error) throw error;
}
