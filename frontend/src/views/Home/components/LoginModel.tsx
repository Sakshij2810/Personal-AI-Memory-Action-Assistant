import { FiX } from "react-icons/fi";
import { FcGoogle } from "react-icons/fc";
import { motion } from "motion/react";
import { toast } from "sonner";
import { useGoogleLogin } from "../../../hooks/useAuth";
import axios from "axios";

interface LoginModelProps {
  onClose: () => void;
}

const LoginModel = ({ onClose }: LoginModelProps) => {
  const { mutate: googleLogin, isPending } = useGoogleLogin();

  const handleGoogleAuth = () => {
    googleLogin(undefined, {
      onSuccess: () => onClose(),
      onError: (error) => {
        toast.error(
          axios.isAxiosError(error)
            ? error.response?.data?.message || "Error while login."
            : "Something went wrong.",
        );
      },
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-md px-4">
      <div className="relative w-full max-w-sm theme-surface border theme-border rounded-2xl overflow-hidden shadow-[0_8px_32px_rgba(0,0,0,0.25)]">
        <div className="absolute inset-0 bg-gradient-to-br from-white/[0.06] via-transparent to-transparent pointer-events-none" />

        <div className="relative p-7">
          <button
            onClick={onClose}
            aria-label="Close login modal"
            className="absolute top-4 right-4 theme-text-muted hover:theme-text transition-colors"
          >
            <FiX size={16} />
          </button>

          <h2 className="text-lg font-bold text-center mb-2 theme-text">
            Sign In to{" "}
            <span className="font-extrabold text-lg tracking-tight theme-text">
              MemoSphereAI
            </span>
          </h2>

          <p className="theme-text-secondary text-center text-xs">
            Continue your AI memory agent journey
          </p>

          <div className="mt-7">
            <motion.button
              onClick={handleGoogleAuth}
              disabled={isPending}
              whileHover={{ scale: isPending ? 1 : 1.04 }}
              whileTap={{ scale: isPending ? 1 : 0.97 }}
              className="w-full flex items-center justify-center gap-3 py-3 rounded-xl border theme-border theme-bg-tertiary theme-text hover:theme-border-secondary shadow-inner transition-all disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <FcGoogle size={18} />
              <span className="font-medium text-sm theme-text">
                {isPending ? "Signing in..." : "Continue with Google"}
              </span>
            </motion.button>
          </div>
        </div>

        <div className="relative border-t theme-border theme-bg-secondary p-4 text-center">
          <p className="theme-text-muted text-xs">
            Secure authentication powered by Firebase
          </p>
        </div>
      </div>
    </div>
  );
};

export default LoginModel;
