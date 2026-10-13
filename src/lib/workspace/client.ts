export async function responseError(response: Response) {
  try {
    const data = await response.json();
    if (typeof data.error === "string") return data.error as string;
  } catch {
    /* Fall back for non-JSON errors. */
  }
  return "Avatar could not complete that request. Please try again.";
}

export async function requestJson<T>(
  url: string,
  method = "GET",
  value?: unknown,
): Promise<T> {
  const response = await fetch(url, {
    method,
    cache: "no-store",
    headers: workspaceHeaders(value !== undefined),
    body: value === undefined ? undefined : JSON.stringify(value),
  });
  if (!response.ok) throw new Error(await responseError(response));
  return response.json() as Promise<T>;
}

export function workspaceHeaders(json = true) {
  const headers: Record<string, string> = json
    ? { "Content-Type": "application/json" }
    : {};
  if (typeof window !== "undefined") {
    const company = new URL(window.location.href).searchParams.get("company");
    if (company) headers["x-avatar-company"] = company;
  }
  return headers;
}
