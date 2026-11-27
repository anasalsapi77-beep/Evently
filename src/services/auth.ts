
import { supabase } from "./supabase";


export async function signUpWithEmail(
    fullName: string,
    email: string,
    password: string,
) {
    const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
            emailRedirectTo: `${window.location.origin}/`,
            data: {
                full_name: fullName.trim(),
            },
        },
    });

    if (error) throw error;

    return data;
}


export async function signInWithEmail(
    email: string,
    password: string,
) {
    const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
    });

    if (error) throw error;

    return data;
}

export async function signOut() {
    const { error } = await supabase.auth.signOut();

    if (error) throw error;
}

export async function requestPasswordReset(email: string) {
    const redirectTo = `${window.location.origin}/reset-password`;

    const { error } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        { redirectTo },
    );

    if (error) throw error;
}

export async function updatePassword(password: string) {
    const { data, error } = await supabase.auth.updateUser({
        password,
    });

    if (error) throw error;

    return data;
}
