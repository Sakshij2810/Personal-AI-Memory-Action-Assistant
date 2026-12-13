import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { GiArtificialHive, GiTwoCoins } from "react-icons/gi";
import { FiLogOut, FiPlus, FiSidebar, FiShield } from "react-icons/fi";

import { REACT_APP_NAV_ROUTES } from "../../../Router/AppNavigation";
import type { User } from "../../../types/user";
import { useNavigate } from "react-router-dom";
import { FaCirclePlus } from "react-icons/fa6";
import { NAV_ITEMS, STORAGE_ITEMS } from "../types";
import axios from "axios";
import { toast } from "sonner";
import { useLogout } from "../../../hooks/useAuth";
import ThemeSwitcher from "../../../components/common/ThemeSwitcher";

export interface SidebarProps {
  user: User;
}

const Sidebar = ({ user }: SidebarProps) => {
  const { mutate: logout, isPending: isLoggingOut } = useLogout();

  const navigate = useNavigate();
  const avatar = user?.display_name
    ? user.display_name
        .split(" ")
        .map((n) => n[0])
        .join("")
        .toUpperCase()
        .slice(0, 2)
    : "U";

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [mobileOpen, setMobileOpen] = useState<boolean>(false);

  // handle Logout
  const handleLogout = () => {
    logout(undefined, {
      onSuccess: (data) => {
        if (data?.success) {
          navigate("/");
        } else {
          toast.error("Unable to logout. Please try again.");
        }
      },

      onError: (error) => {
        toast.error(
          axios.isAxiosError(error)
            ? error.response?.data?.message || "Error while logout."
            : "Something went wrong.",
        );
      },
    });
  };

  const inner = (
    <div className="flex flex-col h-full">
      {/* section : logo and toggle button */}
      <div
        className={`px-3 h-[52px] border-b theme-border shrink-0 flex items-center ${
          sidebarOpen ? "justify-between" : "justify-center"
        }`}
      >
        {sidebarOpen && (
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg theme-accent flex items-center justify-center shrink-0 shadow-[0_4px_14px_rgba(0,0,0,0.25)]">
              <GiArtificialHive size={19} />
            </div>
            <motion.span
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.15 }}
              className="font-extrabold text-sm tracking-tight theme-text whitespace-nowrap"
            >
              MemoSphereAI
            </motion.span>
          </div>
        )}

        <div className="flex items-center ">
          {/* desktop toggle button */}
          <motion.button
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="cursor-pointer hidden md:flex theme-text-muted hover:theme-text transition-colors shrink-0"
          >
            <FiSidebar size={15} />
          </motion.button>

          {/* mobile toggle button */}
          <motion.button
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => setMobileOpen(!mobileOpen)}
            className="cursor-pointer md:hidden  theme-text-muted hover:theme-text transition-colors shrink-0"
          >
            <FiSidebar size={15} />
          </motion.button>
        </div>
      </div>

      {/*  section : upload images */}
      <div className="px-2.5 pt-3 pb-1.5 shrink-0">
        <motion.button
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.97 }}
          onClick={() => navigate(REACT_APP_NAV_ROUTES.upload_images)}
          className={`w-full flex items-center gap-2 theme-accent font-semibold rounded-lg py-2 transition-all shadow-[0_4px_14px_rgba(0,0,0,0.15)] cursor-pointer opacity-95 hover:opacity-85 ${
            sidebarOpen ? "px-2.5 " : "justify-center px-0"
          }`}
        >
          <FiPlus size={14} className="shrink-0" />
          <AnimatePresence>
            {sidebarOpen && (
              <motion.span
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.13 }}
                className="text-xs whitespace-nowrap"
              >
                Upload Images
              </motion.span>
            )}
          </AnimatePresence>
        </motion.button>
      </div>

      {/*  section : user storage */}
      <AnimatePresence>
        {sidebarOpen && (
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.13 }}
            className="px-3 pt-2.5 pb-1 text-[10px] font-semibold uppercase tracking-widest theme-text-muted"
          >
            Storage
          </motion.p>
        )}
      </AnimatePresence>

      <nav className="flex flex-col gap-0.5 px-2.5">
        {STORAGE_ITEMS.map((nav, i) => {
          const Icon = nav.icon;

          return (
            <motion.button
              key={i}
              onClick={() => {
                navigate(nav.path);
                setMobileOpen(false);
              }}
              whileHover={{ x: sidebarOpen ? 3 : 0 }}
              transition={{ duration: 0.13 }}
              className={`flex items-center gap-2.5 rounded-lg py-2 transition-all text-xs font-medium theme-text-secondary hover:theme-text theme-hover cursor-pointer ${
                sidebarOpen ? "px-2.5 " : "justify-center px-0"
              }`}
            >
              <span className="shrink-0">
                <Icon size={15} />
              </span>

              {sidebarOpen && (
                <span className="whitespace-nowrap">{nav.label}</span>
              )}
            </motion.button>
          );
        })}
      </nav>

      {/*  section : nav items */}
      <AnimatePresence>
        {sidebarOpen && (
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.13 }}
            className="px-3 pt-2.5 pb-1 text-[10px] font-semibold uppercase tracking-widest theme-text-muted"
          >
            Memory Agents
          </motion.p>
        )}
      </AnimatePresence>

      <nav className="flex flex-col gap-0.5 px-2.5 flex-1">
        {NAV_ITEMS.map((nav, i) => {
          const Icon = nav.icon;

          return (
            <motion.button
              key={i}
              onClick={() => {
                navigate(nav.path);
                setMobileOpen(false);
              }}
              whileHover={{ x: sidebarOpen ? 3 : 0 }}
              transition={{ duration: 0.13 }}
              className={`flex items-center gap-2.5 rounded-lg py-2 transition-all text-xs font-medium theme-text-secondary hover:theme-text theme-hover cursor-pointer ${
                sidebarOpen ? "px-2.5 " : "justify-center px-0"
              }`}
            >
              <span className="shrink-0">
                <Icon size={15} />
              </span>

              {sidebarOpen && (
                <span className="whitespace-nowrap">{nav.label}</span>
              )}
            </motion.button>
          );
        })}
      </nav>

      {/* Admin navigation: shown only to verified admins */}
      {user?.is_admin && (
        <>
          <div className="px-3 pt-3 pb-1 text-[10px] font-semibold uppercase tracking-widest theme-text-muted">
            Administration
          </div>
          <nav className="px-2.5 pb-3">
            <motion.button
              onClick={() => {
                navigate(REACT_APP_NAV_ROUTES.admin);
                setMobileOpen(false);
              }}
              whileHover={{ x: sidebarOpen ? 3 : 0 }}
              className={`w-full flex items-center gap-2.5 rounded-lg py-2 text-xs font-medium theme-text-secondary hover:theme-text theme-hover cursor-pointer ${
                sidebarOpen ? "px-2.5" : "justify-center px-0"
              }`}
            >
              <FiShield size={15} />
              {sidebarOpen && <span>Admin Dashboard</span>}
            </motion.button>
          </nav>
        </>
      )}

      {/* section : bottom coins and logout */}
      <div className="border-t theme-border p-2.5 shrink-0">
        <ThemeSwitcher collapsed={!sidebarOpen} />
        {/* coins */}
        <AnimatePresence>
          {sidebarOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.13 }}
              onClick={() => navigate(REACT_APP_NAV_ROUTES.billing)}
              className="group flex cursor-pointer items-center justify-between gap-2.5 rounded-lg border theme-border theme-bg-tertiary theme-text px-2.5 py-1.5 mb-2.5 transition-all hover:theme-border shadow-[0_8px_24px_rgba(0,0,0,0.2)]"
            >
              <div className="flex items-center gap-1.5">
                <GiTwoCoins size={15} className="text-yellow-500 shrink-0" />

                <div className="flex flex-col">
                  <span className="text-[9px] uppercase tracking-wider theme-text-muted font-medium">
                    Interview Coins
                  </span>
                  {/* <span className="text-xs font-bold text-white">
                    {user?.interviewCoin}
                  </span> */}
                </div>
              </div>
              <div>
                <FaCirclePlus
                  size={16}
                  className="opacity-70 transition-transform duration-200 group-hover:scale-110"
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div
          className={`flex items-center gap-2 ${sidebarOpen ? "" : "justify-center"}`}
        >
          <button
            type="button"
            onClick={() => navigate(REACT_APP_NAV_ROUTES.me)}
            aria-label="Open my profile"
            className="w-7 h-7 rounded-full theme-accent flex items-center justify-center shrink-0 hover:opacity-80"
          >
            <span className="font-bold text-[10px]">{avatar}</span>
          </button>
          <AnimatePresence>
            {sidebarOpen && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex-1 min-w-0"
              >
                <button
                  type="button"
                  onClick={() => navigate(REACT_APP_NAV_ROUTES.me)}
                  className="block w-full min-w-0 text-left hover:opacity-80"
                >
                  <p className="theme-text text-[11px] font-semibold truncate">
                    {user?.display_name ?? "User"}
                  </p>
                  <p className="theme-text-muted text-[9px] truncate">
                    {user?.email ?? "user@email.com"}
                  </p>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
          <AnimatePresence>
            {sidebarOpen && (
              <motion.button
                onClick={handleLogout}
                disabled={isLoggingOut}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                whileHover={{ scale: 1.15 }}
                className="theme-text-muted hover:theme-text transition-colors ml-auto"
              >
                <FiLogOut size={13} />
              </motion.button>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <motion.aside
        animate={{ width: sidebarOpen ? 260 : 72 }}
        transition={{ duration: 0.25, ease: "easeInOut" }}
        className="hidden md:flex sticky top-0 h-screen shrink-0 theme-surface border-r theme-border flex-col overflow-hidden"
      >
        {inner}
      </motion.aside>
      {/* black space  */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 bg-black/30 z-40 md:hidden"
          />
        )}
      </AnimatePresence>

      {/* mobile sidebar */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.aside
            initial={{ x: -280 }}
            animate={{ x: 0 }}
            exit={{ x: -280 }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
            className="fixed top-0 left-0 h-screen w-[280px] max-w-[85vw] theme-surface border-r theme-border flex flex-col z-50 md:hidden overflow-hidden"
          >
            {inner}
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
};

export default Sidebar;
