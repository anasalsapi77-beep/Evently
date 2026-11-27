import { useEffect, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { supabase } from "../services/supabase";
import { useAuth } from "../hooks/AuthProvider";
import "./NotificationBell.css";

type NotificationRow = {
  id: string;
  title: string;
  message: string;
  href: string | null;
  is_read: boolean;
  created_at: string;
};

export default function NotificationBell() {
  const { user } = useAuth();
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      if (!user) { setItems([]); return; }
      const { data } = await supabase.from("notifications")
        .select("id, title, message, href, is_read, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(12);
      if (active) setItems((data ?? []) as NotificationRow[]);
    }
    void load();
    return () => { active = false; };
  }, [user?.id, user]);

  async function markRead(item: NotificationRow) {
    if (!user || item.is_read || busyId) return;
    setBusyId(item.id);
    const { error } = await supabase.from("notifications").update({ is_read: true }).eq("id", item.id).eq("user_id", user.id);
    if (!error) setItems((current) => current.map((row) => row.id === item.id ? { ...row, is_read: true } : row));
    setBusyId("");
  }

  async function markAllRead() {
    if (!user || busyId) return;
    setBusyId("all");
    const { error } = await supabase.from("notifications").update({ is_read: true }).eq("user_id", user.id).eq("is_read", false);
    if (!error) setItems((current) => current.map((row) => ({ ...row, is_read: true })));
    setBusyId("");
  }

  if (!user) return null;
  const unread = items.filter((item) => !item.is_read).length;
  return (
    <div className="notification-root">
      <button className="notification-trigger" type="button" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <Bell size={19} />{unread > 0 && <span className="notification-count">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && <div className="notification-popover">
        <div className="notification-heading"><div><strong>Notifications</strong><small>{unread ? `${unread} unread` : "You're all caught up"}</small></div><button type="button" onClick={() => void markAllRead()} disabled={!unread || busyId === "all"} aria-label="Mark all as read"><CheckCheck size={17} /></button></div>
        {items.length ? <div className="notification-list">{items.map((item) => {
          const href = item.href?.startsWith("/") ? item.href : "/my-bookings";
          return <Link key={item.id} to={href} className={`notification-item ${item.is_read ? "read" : "unread"}`} onClick={() => { void markRead(item); setOpen(false); }}>
            <span className="notification-unread-dot" /><span className="notification-copy"><strong>{item.title}</strong><span>{item.message}</span><small>{new Date(item.created_at).toLocaleString()}</small></span>
          </Link>;
        })}</div> : <div className="notification-empty">Booking and event updates will appear here.</div>}
      </div>}
    </div>
  );
}
