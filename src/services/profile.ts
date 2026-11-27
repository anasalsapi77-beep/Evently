
import { supabase } from "./supabase";

export type UserRole = "user" | "organizer" | "admin";

export type Profile = {
    id: string;
    full_name: string;
    avatar_url: string | null;
    role: UserRole;
    created_at: string;
};

export async function getMyProfile(userId: string): Promise<Profile> {
    const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, avatar_url, role, created_at")
        .eq("id", userId)
        .single();

    if (error) throw error;

    return data as Profile;
}

export async function updateMyProfile(
    userId: string,
    fullName: string,
    avatarUrl: string,
): Promise<Profile> {
    const { data, error } = await supabase
        .from("profiles")
        .update({
            full_name: fullName.trim(),
            avatar_url: avatarUrl.trim() || null,
        })
        .eq("id", userId)
        .select("id, full_name, avatar_url, role, created_at")
        .single();

    if (error) throw error;

    return data as Profile;
}
