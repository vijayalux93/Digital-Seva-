# Firebase Security Specification & Hardening Policy

This specification governs the database structure of **CSC Business Manager** to enforce absolute Zero-Trust data invariants across all operations.

## 1. Data Invariants & Access Tiers

*   **Employee Profiles (`employees/{uid}`)**:
    *   *Self Read*: Employees can read their own profile.
    *   *Admin Read/Write*: Admins can search, read, modify, or delete any employee profiles.
    *   *Update Protection*: Employees are strictly prohibited from changing their own `role` or `status` fields to prevent self-assigned privilege escalation.
*   **Attendance (`attendance/{id}`)**:
    *   *Self Read/Create*: Signed-in employees can record clock-in and clock-out details for themselves.
    *   *Validation*: Clock-in `employeeId` must match the authenticated user UID. `loginTime` must match server time.
    *   *Admin Read/Write*: Admins have full auditing access to all attendance records.
*   **Transactions (`transactions/{id}`)**:
    *   *Role-based write*: Employees can register and update transactions on-site.
    *   *Data protection*: Employees can only read transactions created by themselves (i.e. `employeeId == request.auth.uid`), whereas Admins can index, read, and delete everything.
    *   *Terminal Locking*: Once status of a service transaction reaches `Completed`, it is immutable for regular workers; only administrators may modify or correct it.
*   **Customer Feedback & Loyalty (`feedback/{id}`, `loyalty/{id}`)**:
    *   *Creation restriction*: Customer transactions must map to valid services. Anyone can create feedback (customer portal), but only Admins can view/query aggregate satisfactions.
*   **Complaints (`complaints/{id}`)**:
    *   *Customer access*: Customers can view or comment only on tickets matching their mobile number.
    *   *Staff handling*: Employees assigned can review and update tickets. Admins can update all.

---

## 2. The "Dirty Dozen" Attack Payloads

The following malicious payloads must be blocked and rejected by `firestore.rules`:

1.  **Privilege Escalation Model (Self-Admin)**
    *   *Target*: `employees/attacker_uid`
    *   *Payload*: `{"id": "attacker_uid", "name": "Hack", "mobile": "9999999999", "role": "admin", "status": "active"}`
    *   *Reason to deny*: Regular accounts cannot write or elevate themselves to `admin` role.

2.  **Shadow Employee Creation (Orphan Registration)**
    *   *Target*: `employees/other_uid`
    *   *Payload*: `{"id": "other_uid", "name": "Fake Employee", "mobile": "9876543210", "role": "employee", "status": "active"}`
    *   *Reason to deny*: Standard authenticated user cannot register a profile for another UID.

3.  **Spoofed GPS Entry (Clock-in for Another Employee)**
    *   *Target*: `attendance/someone_else_2026-06-01`
    *   *Payload*: `{"id": "someone_else_2026-06-01", "employeeId": "target_uid", "employeeName": "Target Admin", "date": "2026-06-01", "loginTime": "2026-06-01T00:00:00Z"}`
    *   *Reason to deny*: `employeeId` in payload does not match requester UID.

4.  **Denial-of-Wallet Path Flooding**
    *   *Target*: `attendance/excessive_id_xxxxxxxxxxxxxxxxxxxxxxxxxx` (ID > 200 chars)
    *   *Reason to deny*: `isValidId()` restricts string ID sizes.

5.  **Illegal Work Log Editing (Lockout bypass)**
    *   *Target*: `transactions/txn_123`
    *   *Action*: Modify completed transaction values
    *   *Payload*: `{"serviceCharge": 0, "profitMargin": 0, "status": "Pending"}` where existing state is `status: "Completed"`
    *   *Reason to deny*: Terminal state locking blocks modification from non-admin accounts.

6.  **Fake Transaction Hijack (Forged Registering Employee)**
    *   *Target*: `transactions/txn_999`
    *   *Payload*: `{"id": "txn_999", "serviceName": "Aadhaar Services", "employeeId": "target_uid", "customerName": "Ramesh", "customerMobile": "9900001111", "serviceCharge": 500, "govtFee": 100, "profitMargin": 400, "status": "Completed", "paymentStatus": "Paid" }`
    *   *Reason to deny*: EmployeeId must match writing user's authentic UID.

7.  **Unbounded Large String Injection (Resource Poisoning)**
    *   *Target*: `transactions/txn_222`
    *   *Field*: `customerName` = `"<1MB generated text string>"`
    *   *Reason to deny*: String size constraints in schemas.

8.  **Loyalty Ledger Manipulator (Free Coins)**
    *   *Target*: `loyalty/customer_mobile`
    *   *Payload*: `{"id": "customer_mobile", "customerName": "Self", "points": 999999, "serviceCount": 1 }`
    *   *Reason to deny*: Self-assigned modifications of the loyalty database by direct customer account is barred without admin verification.

9.  **Feedback Spoofing (Rating Forgery)**
    *   *Target*: `feedback/fb_111`
    *   *Payload*: `{"id": "fb_111", "transactionId": "txn_333", "rating": 55, "sentiment": "Positive", "createdAt": "2026-06-01T04:00:00Z"}`
    *   *Reason to deny*: `rating` must float between 1 and 5.

10. **Expense Fraud Injection**
    *   *Target*: `expenses/exp_000`
    *   *Payload*: `{"amount": -5000, "category": "Rent", "date": "2026-06-01"}`
    *   *Reason to deny*: Negative values or unauthorized employee expense logging.

11. **Malicious Stock Depletion (Inventory Poisoning)**
    *   *Target*: `inventory/inv_123`
    *   *Payload*: `{"stockIn": 100, "stockOut": 999999, "minRequired": 10}`
    *   *Reason to deny*: Stock subtraction must lead to non-negative and audited updates.

12. **PII Data Scraper (Blanket List Attack)**
    *   *Action*: Request list of all client phone numbers.
    *   *Query*: `db.collection('transactions').get()` where user is not an administrator.
    *   *Reason to deny*: Secured list queries enforce constraints restricting queries to `resource.data.employeeId == request.auth.uid`.

---

## 3. Test Coverage Strategy

All defensive rules formulated in `firestore.rules` are checked under strict Zero-Trust boundaries. 
A sandbox simulation is constructed within index patterns matching `DRAFT_firestore.rules` before syncing to operational stores.
