export type Toast = { type: "success" | "error"; message: string };

export function addToast(current: Toast[], toast: Toast): Toast[] {
  return current.some((item) => item.type === toast.type && item.message === toast.message)
    ? current
    : [...current, toast];
}

export function dismissToast(current: Toast[], toast: Toast): Toast[] {
  return current.filter((item) => item !== toast);
}
