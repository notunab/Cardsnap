
const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5051";

export interface ContactInput {
  name: string;
  designation?: string;
  company?: string;
  phone?: string;
  email?: string;
  address?: string;
}

export interface Contact {
  id: string;
  name: string;
  designation: string;
  company: string;
  phone: string;
  email: string;
  address: string;
  createdAt: number;
}

// Convert API response into the format used by CardSnap
function mapContact(row: any): Contact {
  return {
    id: row.id ?? row.Id,
    name: row.name ?? row.Name ?? "",
    designation: row.designation ?? row.Designation ?? "",
    company: row.company ?? row.Company ?? "",
    phone: row.phone ?? row.Phone ?? "",
    email: row.email ?? row.Email ?? "",
    address: row.address ?? row.Address ?? "",
    createdAt: new Date(
      row.createdAt ?? row.CreatedAt ?? Date.now()
    ).getTime(),
  };
}

// Common API request handler
async function apiRequest(
  endpoint: string,
  options: RequestInit = {}
) {
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      errorText || `API request failed: ${response.status}`
    );
  }

  if (response.status === 204) {
    return null;
  }

  return response.json();
}

// GET: Fetch all contacts
export async function getContacts(): Promise<Contact[]> {
  const data = await apiRequest("/api/contacts");

  return (data ?? []).map(mapContact);
}

// POST: Add a new contact
export async function addContact(
  contact: ContactInput
): Promise<Contact> {
  const data = await apiRequest("/api/contacts", {
    method: "POST",
    body: JSON.stringify(contact),
  });

  return mapContact(data.contact ?? data);
}

// PUT: Update an existing contact
export async function updateContact(
  id: string,
  contact: Partial<ContactInput>
): Promise<Contact> {
  const data = await apiRequest(
    `/api/contacts/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      body: JSON.stringify(contact),
    }
  );

  return mapContact(data.contact ?? data);
}

// DELETE: Delete a contact
export async function deleteContact(id: string): Promise<void> {
  await apiRequest(
    `/api/contacts/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
    }
  );
}
