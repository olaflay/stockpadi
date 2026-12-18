import type { Metadata } from "next";
import ResetPasswordForm from "./ResetPasswordForm";

export const metadata: Metadata = { referrer: "no-referrer", robots: { index: false, follow: false } };

export default function ResetPasswordPage() { return <ResetPasswordForm />; }
