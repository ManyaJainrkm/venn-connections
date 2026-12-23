// Addresses that only colleges hand out: .edu, .edu.in, .ac.in, .ac.uk and so on.
const collegeAddress = /^[^\s@]+@([a-z0-9-]+\.)+(edu|edu\.[a-z]{2}|ac\.[a-z]{2})$/;

// Lower-cases the address and drops any "+tag", so one inbox is one student.
// Returns null when it isn't a college address.
export function normalizeCollegeEmail(input: string): string | null {
  const email = String(input ?? "")
    .trim()
    .toLowerCase()
    .replace(/\+[^@]*(?=@)/, "");
  return email.length <= 254 && collegeAddress.test(email) ? email : null;
}
