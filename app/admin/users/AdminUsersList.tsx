"use client";

import {
  Search,
  Filter,
  Eye,
  Shield,
  ShieldOff,
  Loader2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Pencil,
  User,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, Fragment } from "react";

interface UserData {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
  role: string;
  deletedAt: string | null;
  createdAt: string;
  ordersCount: number;
  bookingsCount: number;
  subscriptionsCount: number;
  activeMembership: string | null;
}

interface AdminUsersListProps {
  initialUsers: UserData[];
  initialTotal: number;
  initialMissingNameCount: number;
  initialDeletedCount: number;
}

type RoleFilter = "ALL" | "USER" | "ADMIN";
type AccountStatusFilter = "ACTIVE" | "DELETED" | "ALL";

export function AdminUsersList({
  initialUsers,
  initialTotal,
  initialMissingNameCount,
  initialDeletedCount,
}: AdminUsersListProps) {
  const router = useRouter();
  const [users, setUsers] = useState(initialUsers);
  const [total, setTotal] = useState(initialTotal);
  const [missingNameCount, setMissingNameCount] = useState(initialMissingNameCount);
  const [searchTerm, setSearchTerm] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("ALL");
  const [statusFilter, setStatusFilter] = useState<AccountStatusFilter>("ACTIVE");
  const [onlyMissingName, setOnlyMissingName] = useState(false);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [expandedUser, setExpandedUser] = useState<string | null>(null);

  const [showRoleModal, setShowRoleModal] = useState<string | null>(null);
  const [roleReason, setRoleReason] = useState("");
  const [changingRoleId, setChangingRoleId] = useState<string | null>(null);
  const [roleError, setRoleError] = useState<string | null>(null);

  const [editingUser, setEditingUser] = useState<UserData | null>(null);
  const [editNameValue, setEditNameValue] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [editNameError, setEditNameError] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<string | null>(null);
  const hasInteractedRef = useRef(false);

  useEffect(() => {
    setUsers(initialUsers);
    setTotal(initialTotal);
    setMissingNameCount(initialMissingNameCount);
  }, [initialUsers, initialTotal, initialMissingNameCount]);

  useEffect(() => {
    if (!hasInteractedRef.current) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoadingList(true);
      setListError(null);
      try {
        const params = new URLSearchParams({ limit: "100", status: statusFilter });
        if (searchTerm.trim()) {
          params.set("q", searchTerm.trim());
        }
        if (roleFilter !== "ALL") {
          params.set("role", roleFilter);
        }
        if (onlyMissingName) {
          params.set("missingName", "true");
        }

        const response = await fetch(`/api/admin/users?${params.toString()}`, {
          signal: controller.signal,
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          setListError(data.error || "No se pudo cargar la lista de usuarios.");
          return;
        }
        setUsers(data.users ?? []);
        setTotal(typeof data.total === "number" ? data.total : (data.users ?? []).length);
      } catch (error) {
        if ((error as { name?: string })?.name !== "AbortError") {
          setListError("No se pudo buscar usuarios.");
        }
      } finally {
        setLoadingList(false);
      }
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchTerm, roleFilter, statusFilter, onlyMissingName]);

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString("es-CO", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  };

  const getRoleBadge = (role: string) => {
    const styles: Record<string, string> = {
      ADMIN: "bg-blue-100 text-blue-700",
      USER: "bg-gray-100 text-gray-700",
    };
    const labels: Record<string, string> = {
      ADMIN: "Admin",
      USER: "Usuario",
    };
    return (
      <span
        className={`px-2 py-1 rounded-full text-xs font-medium ${styles[role] || "bg-gray-100 text-gray-700"}`}
      >
        {labels[role] || role}
      </span>
    );
  };

  const getMembershipBadge = (tierName: string | null) => {
    if (!tierName) {
      return (
        <span className="px-2 py-1 rounded-full text-xs font-medium bg-gray-50 text-gray-400">
          Sin membresía
        </span>
      );
    }

    const lowerName = tierName.toLowerCase();
    let style = "bg-violet-100 text-violet-700";

    if (lowerName.includes("esencia")) {
      style = "bg-pink-100 text-pink-700";
    } else if (lowerName.includes("divinidad")) {
      style = "bg-indigo-100 text-indigo-700";
    }

    return (
      <span className={`px-2 py-1 rounded-full text-xs font-medium ${style}`}>{tierName}</span>
    );
  };

  const openEditNameModal = (user: UserData) => {
    setEditingUser(user);
    setEditNameValue(user.name || "");
    setEditNameError(null);
    setFeedback(null);
  };

  const handleSaveName = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingUser) {
      return;
    }

    const trimmed = editNameValue.trim();
    if (!trimmed) {
      setEditNameError("Escribe el nombre y apellidos del usuario.");
      return;
    }

    setSavingName(true);
    setEditNameError(null);
    try {
      const response = await fetch(`/api/admin/users/${editingUser.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setEditNameError(data.error || "Error al actualizar el nombre");
        return;
      }

      const updatedName: string = data.user?.name || trimmed;
      const hadNoName = !editingUser.name?.trim();
      setUsers((current) => {
        const mapped = current.map((item) =>
          item.id === editingUser.id ? { ...item, name: updatedName } : item
        );
        return onlyMissingName ? mapped.filter((item) => !item.name?.trim()) : mapped;
      });
      if (hadNoName) {
        setMissingNameCount((count) => Math.max(0, count - 1));
        if (onlyMissingName) {
          setTotal((current) => Math.max(0, current - 1));
        }
      }
      setFeedback(`Nombre guardado para ${editingUser.email}`);
      setEditingUser(null);
      setEditNameValue("");
      router.refresh();
    } catch {
      setEditNameError("Error al actualizar el nombre");
    } finally {
      setSavingName(false);
    }
  };

  const handleChangeRole = async () => {
    if (!showRoleModal) {
      return;
    }

    const targetUser = users.find((u) => u.id === showRoleModal);
    if (!targetUser) {
      return;
    }

    const newRole = targetUser.role === "ADMIN" ? "USER" : "ADMIN";

    setChangingRoleId(showRoleModal);
    setRoleError(null);
    try {
      const response = await fetch(`/api/admin/users/${showRoleModal}/role`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: newRole,
          reason: roleReason,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setRoleError(data.error || "Error al cambiar rol");
        return;
      }

      setUsers((current) =>
        current.map((item) => (item.id === showRoleModal ? { ...item, role: newRole } : item))
      );
      setFeedback(data.message || "Rol actualizado exitosamente");
      setShowRoleModal(null);
      setRoleReason("");
      router.refresh();
    } catch {
      setRoleError("Error al cambiar rol");
    } finally {
      setChangingRoleId(null);
    }
  };

  const getUserToChange = () => {
    return users.find((u) => u.id === showRoleModal);
  };

  const roleActionLabel = getUserToChange()?.role === "ADMIN" ? "Quitar Admin" : "Hacer Admin";

  return (
    <>
      {/* Filters */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 space-y-3">
        <div className="flex flex-col lg:flex-row gap-3">
          {/* Search */}
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="Buscar por email o nombre..."
              value={searchTerm}
              onChange={(e) => {
                hasInteractedRef.current = true;
                setSearchTerm(e.target.value);
              }}
              className="w-full min-h-11 pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#8A4BAF] font-dm-sans text-sm"
            />
          </div>

          {/* Role Filter */}
          <select
            value={roleFilter}
            aria-label="Filtrar por rol"
            onChange={(e) => {
              hasInteractedRef.current = true;
              setRoleFilter(e.target.value as RoleFilter);
            }}
            className="min-h-11 px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#8A4BAF] font-dm-sans text-sm"
          >
            <option value="ALL">Todos los roles</option>
            <option value="USER">Usuarios</option>
            <option value="ADMIN">Administradores</option>
          </select>

          {/* Account Status Filter */}
          <select
            value={statusFilter}
            aria-label="Filtrar por estado de cuenta"
            onChange={(e) => {
              hasInteractedRef.current = true;
              setStatusFilter(e.target.value as AccountStatusFilter);
            }}
            className="min-h-11 px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#8A4BAF] font-dm-sans text-sm"
          >
            <option value="ACTIVE">Activos</option>
            <option value="DELETED">Eliminados ({initialDeletedCount})</option>
            <option value="ALL">Todos</option>
          </select>

          {/* Missing Name Filter */}
          <button
            type="button"
            aria-pressed={onlyMissingName}
            onClick={() => {
              hasInteractedRef.current = true;
              setOnlyMissingName((prev) => !prev);
            }}
            className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border px-4 py-2 text-sm font-dm-sans font-medium transition-colors ${
              onlyMissingName
                ? "border-amber-500 bg-amber-50 text-amber-800"
                : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
            }`}
          >
            <span>Sin nombre</span>
            <span
              className={`rounded-full px-2 py-0.5 text-xs ${
                onlyMissingName ? "bg-amber-200 text-amber-900" : "bg-amber-100 text-amber-800"
              }`}
            >
              {missingNameCount}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-gray-500 font-dm-sans">
          <span>
            Mostrando {users.length} de {total} usuarios
          </span>
          {loadingList && (
            <span className="inline-flex items-center gap-1.5 text-xs text-[#654177]">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Buscando...
            </span>
          )}
        </div>

        {feedback && (
          <div className="rounded-lg bg-green-50 border border-green-200 px-3 py-2 text-sm text-green-800 font-dm-sans">
            {feedback}
          </div>
        )}

        {listError && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700 font-dm-sans">
            {listError}
          </div>
        )}
      </div>

      {/* Mobile Cards (Mobile First) */}
      <div className="space-y-3 md:hidden">
        {users.map((user) => {
          const isMissingName = !user.name?.trim();
          return (
            <div key={user.id} className="bg-white rounded-xl border border-gray-200 p-4 space-y-3">
              <div className="flex items-start gap-3">
                {user.image ? (
                  <Image
                    src={user.image}
                    alt={user.name || "Usuario"}
                    width={40}
                    height={40}
                    className="rounded-full shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-[#f8f0f5] flex items-center justify-center shrink-0">
                    <User className="w-5 h-5 text-[#8A4BAF]" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium text-gray-900 font-dm-sans break-words">
                      {isMissingName ? (
                        <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                          Sin nombre
                        </span>
                      ) : (
                        user.name
                      )}
                    </p>
                    {getRoleBadge(user.role)}
                    {user.deletedAt && (
                      <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700">
                        Eliminado
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-600 font-dm-sans break-all mt-1">{user.email}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600 font-dm-sans">
                {getMembershipBadge(user.activeMembership)}
                <span>· {user.ordersCount} órdenes</span>
                <span>· {user.bookingsCount} sesiones</span>
                <span>· {formatDate(user.createdAt)}</span>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => openEditNameModal(user)}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#d8c7e3] bg-[#f8f0f5] px-3 py-2 text-xs font-semibold text-[#654177] hover:bg-[#efe1eb] transition-colors"
                >
                  <Pencil className="w-4 h-4" />
                  {isMissingName ? "Completar nombre" : "Editar nombre"}
                </button>
                <Link
                  href={`/admin/users/${user.id}`}
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-gray-300 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 transition-colors"
                >
                  <Eye className="w-4 h-4" />
                  Detalle
                </Link>
                {!user.deletedAt && (
                  <button
                    type="button"
                    onClick={() => {
                      setRoleError(null);
                      setShowRoleModal(user.id);
                    }}
                    aria-label={user.role === "ADMIN" ? "Quitar admin" : "Hacer admin"}
                    className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border px-2.5 transition-colors ${
                      user.role === "ADMIN"
                        ? "border-red-200 text-red-600 hover:bg-red-50"
                        : "border-gray-300 text-gray-600 hover:bg-blue-50 hover:text-blue-600"
                    }`}
                  >
                    {user.role === "ADMIN" ? (
                      <ShieldOff className="w-4 h-4" />
                    ) : (
                      <Shield className="w-4 h-4" />
                    )}
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {users.length === 0 && (
          <div className="bg-white rounded-xl border border-gray-200 text-center py-12 px-4">
            <Filter className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 font-dm-sans text-sm">
              No se encontraron usuarios con los filtros aplicados
            </p>
          </div>
        )}
      </div>

      {/* Desktop Users Table */}
      <div className="hidden md:block bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Usuario
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Rol
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Membresía
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Órdenes
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Sesiones
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Registro
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {users.map((user) => {
                const isMissingName = !user.name?.trim();
                return (
                  <Fragment key={user.id}>
                    <tr
                      className="hover:bg-gray-50 cursor-pointer"
                      onClick={() => setExpandedUser(expandedUser === user.id ? null : user.id)}
                    >
                      <td className="px-4 py-4">
                        <div className="flex items-center gap-3">
                          {expandedUser === user.id ? (
                            <ChevronUp className="w-4 h-4 text-gray-400 flex-shrink-0" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-gray-400 flex-shrink-0" />
                          )}
                          {user.image ? (
                            <Image
                              src={user.image}
                              alt={user.name || "Usuario"}
                              width={36}
                              height={36}
                              className="rounded-full"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-[#f8f0f5] flex items-center justify-center">
                              <User className="w-4 h-4 text-[#8A4BAF]" />
                            </div>
                          )}
                          <div>
                            <p className="text-sm font-medium text-gray-900 font-dm-sans">
                              {isMissingName ? (
                                <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                                  Sin nombre
                                </span>
                              ) : (
                                user.name
                              )}
                            </p>
                            <p className="text-xs text-gray-500 font-dm-sans">{user.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {getRoleBadge(user.role)}
                          {user.deletedAt && (
                            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700">
                              Eliminado
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-4">{getMembershipBadge(user.activeMembership)}</td>
                      <td className="px-4 py-4">
                        <span className="text-sm text-gray-900 font-dm-sans">
                          {user.ordersCount}
                        </span>
                      </td>
                      <td className="px-4 py-4">
                        <span className="text-sm text-gray-900 font-dm-sans">
                          {user.bookingsCount}
                        </span>
                      </td>
                      <td className="px-4 py-4">
                        <span className="text-sm text-gray-900 font-dm-sans">
                          {formatDate(user.createdAt)}
                        </span>
                      </td>
                      <td className="px-4 py-4">
                        <div
                          className="flex items-center justify-end gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => openEditNameModal(user)}
                            className="p-2 text-gray-500 hover:text-[#654177] hover:bg-[#f8f0f5] rounded-lg transition-colors"
                            title={isMissingName ? "Completar nombre" : "Editar nombre"}
                            aria-label={isMissingName ? "Completar nombre" : "Editar nombre"}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <Link
                            href={`/admin/users/${user.id}`}
                            className="p-2 text-gray-500 hover:text-[#8A4BAF] hover:bg-[#f8f0f5] rounded-lg transition-colors"
                            title="Ver detalle"
                            aria-label="Ver detalle"
                          >
                            <Eye className="w-4 h-4" />
                          </Link>
                          {!user.deletedAt && (
                            <button
                              type="button"
                              onClick={() => {
                                setRoleError(null);
                                setShowRoleModal(user.id);
                              }}
                              className={`p-2 rounded-lg transition-colors ${
                                user.role === "ADMIN"
                                  ? "text-gray-500 hover:text-red-600 hover:bg-red-50"
                                  : "text-gray-500 hover:text-blue-600 hover:bg-blue-50"
                              }`}
                              title={user.role === "ADMIN" ? "Quitar admin" : "Hacer admin"}
                              aria-label={user.role === "ADMIN" ? "Quitar admin" : "Hacer admin"}
                            >
                              {user.role === "ADMIN" ? (
                                <ShieldOff className="w-4 h-4" />
                              ) : (
                                <Shield className="w-4 h-4" />
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    {expandedUser === user.id && (
                      <tr>
                        <td colSpan={7} className="px-4 py-4 bg-gray-50">
                          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                            <div>
                              <p className="text-gray-500 font-dm-sans">ID de Usuario</p>
                              <p className="font-mono text-xs text-gray-900">{user.id}</p>
                            </div>
                            <div>
                              <p className="text-gray-500 font-dm-sans">Total Suscripciones</p>
                              <p className="font-medium text-gray-900 font-dm-sans">
                                {user.subscriptionsCount}
                              </p>
                            </div>
                            <div>
                              <p className="text-gray-500 font-dm-sans">Fecha Registro</p>
                              <p className="font-medium text-gray-900 font-dm-sans">
                                {formatDate(user.createdAt)}
                              </p>
                            </div>
                            <div>
                              <p className="text-gray-500 font-dm-sans">Acciones</p>
                              <Link
                                href={`/admin/users/${user.id}`}
                                className="text-[#8A4BAF] hover:underline font-dm-sans flex items-center gap-1"
                              >
                                Ver perfil completo
                                <ExternalLink className="w-3 h-3" />
                              </Link>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        {users.length === 0 && (
          <div className="text-center py-12">
            <Filter className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 font-dm-sans">
              No se encontraron usuarios con los filtros aplicados
            </p>
          </div>
        )}
      </div>

      {/* Edit Name Modal */}
      {editingUser && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <form
            onSubmit={handleSaveName}
            className="bg-white rounded-xl p-6 max-w-md w-full space-y-4"
          >
            <h3 className="font-gazeta text-xl text-[#654177]">
              {editingUser.name?.trim() ? "Editar nombre" : "Completar nombre"}
            </h3>

            <div className="p-3 bg-gray-50 rounded-lg">
              <p className="text-xs text-gray-500 font-dm-sans">Correo del usuario</p>
              <p className="text-sm font-medium text-gray-900 font-dm-sans break-all">
                {editingUser.email}
              </p>
            </div>

            <div>
              <label
                htmlFor="edit-user-name"
                className="block text-sm font-medium text-gray-700 font-dm-sans mb-1"
              >
                Nombre y apellidos
              </label>
              <input
                id="edit-user-name"
                type="text"
                autoFocus
                maxLength={160}
                value={editNameValue}
                onChange={(e) => {
                  setEditNameValue(e.target.value);
                  setEditNameError(null);
                }}
                placeholder="Ej. María Fernanda López"
                className="w-full min-h-11 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#8A4BAF] font-dm-sans text-sm"
              />
              {editNameError && (
                <p className="text-xs text-red-600 font-dm-sans mt-1.5">{editNameError}</p>
              )}
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                disabled={savingName}
                onClick={() => {
                  setEditingUser(null);
                  setEditNameValue("");
                  setEditNameError(null);
                }}
                className="flex-1 min-h-11 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 font-dm-sans text-sm transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingName}
                className="flex-1 min-h-11 px-4 py-2 bg-[#654177] hover:bg-[#563666] text-white rounded-lg font-dm-sans text-sm font-semibold transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {savingName ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Guardando...
                  </>
                ) : (
                  "Guardar"
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Role Change Modal */}
      {showRoleModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl p-6 max-w-md w-full">
            <h3 className="font-gazeta text-xl text-[#654177] mb-4">
              {getUserToChange()?.role === "ADMIN" ? "Quitar Rol de Admin" : "Asignar Rol de Admin"}
            </h3>

            <div className="mb-4 p-3 bg-gray-50 rounded-lg">
              <p className="text-sm text-gray-600 font-dm-sans">Usuario:</p>
              <p className="font-medium text-gray-900 font-dm-sans">
                {getUserToChange()?.name || "Sin nombre"}
              </p>
              <p className="text-sm text-gray-500 font-dm-sans break-all">
                {getUserToChange()?.email}
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 font-dm-sans mb-1">
                  Motivo del cambio (opcional)
                </label>
                <textarea
                  value={roleReason}
                  onChange={(e) => setRoleReason(e.target.value)}
                  placeholder="Ingresa el motivo del cambio de rol..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#8A4BAF] font-dm-sans"
                  rows={3}
                />
              </div>

              {getUserToChange()?.role === "USER" && (
                <div className="p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
                  <p className="text-sm text-yellow-800 font-dm-sans">
                    <strong>Advertencia:</strong> Al asignar rol de administrador, este usuario
                    tendrá acceso completo al panel de administración.
                  </p>
                </div>
              )}

              {roleError && (
                <p className="text-sm text-red-600 font-dm-sans bg-red-50 px-3 py-2 rounded-lg">
                  {roleError}
                </p>
              )}
            </div>

            <div className="flex gap-3 mt-6">
              <button
                type="button"
                onClick={() => {
                  setShowRoleModal(null);
                  setRoleReason("");
                  setRoleError(null);
                }}
                className="flex-1 min-h-11 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 font-dm-sans transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleChangeRole}
                disabled={changingRoleId === showRoleModal}
                className={`flex-1 min-h-11 px-4 py-2 text-white rounded-lg font-dm-sans transition-colors disabled:opacity-50 flex items-center justify-center gap-2 ${
                  getUserToChange()?.role === "ADMIN"
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-blue-600 hover:bg-blue-700"
                }`}
              >
                {changingRoleId === showRoleModal ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Procesando...
                  </>
                ) : (
                  roleActionLabel
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
