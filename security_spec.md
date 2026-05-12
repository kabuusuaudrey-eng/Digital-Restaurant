# Lumiére Dining Security Specification

## Data Invariants
1. Orders must have a valid `total` matching the sum of item prices (checked via app logic, but rules ensure total > 0).
2. Order status can only progress: pending -> preparing -> completed/cancelled.
3. Menu items can only be modified by administrators.
4. Orders cannot be deleted once placed (only cancelled).

## Protected Identities
- `admin`: Users whose UIDs are in the `/admins` collection.

## The "Dirty Dozen" Payloads (Deny Cases)
1. **Public Menu Hack**: Anonymous user trying to change the price of the "Wagyu Burger" to $0.01.
2. **Order Forgery**: User trying to create an order with a `total` of -100.
3. **Status Hijack**: Customer trying to mark their own order as 'completed' without paying/being served.
4. **Identity Spoof**: User trying to set the `authorId` of an order to someone else's UID (if auth were used).
5. **Collection Wipe**: Trying to delete the entire `menu` collection.
6. **Shadow Update**: Adding an `isAdmin: true` field to a user profile (if exists).
7. **Junk ID Poisoning**: Creating an order with a 2MB string as the document ID.
8. **Invalid Enum**: Setting order status to "delivered_by_drone" (not in enum).
9. **Backdating**: Setting `createdAt` to a date in 2010.
10. **Admin collection write**: Non-admin trying to add themselves to the `admins` collection.
11. **Negative Price**: Adding a menu item with a negative price.
12. **Public order list**: Trying to list all orders from all tables without being an admin.

## Initial Rules Draft
- `menu`: public read, admin write.
- `orders`: public create, public get (with ID), admin list/update.
- `admins`: system-only (manual setup).
