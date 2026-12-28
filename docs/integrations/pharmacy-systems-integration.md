# Pharmacies and suppliers

**No other pharmacy, drug database or supplier is connected to the app.** Prescriptions stay inside the hospital. This page says what the app does today.

## What the app does today

| Need                           | What happens                                                                                                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prescription                   | The doctor writes it in a visit. The hospital's own pharmacist checks and dispenses it ([ADR-0004](../adr/0004-strict-pharmacist-gated-prescription-dispensing.md)) |
| Allergies, interactions, doses | Checked with the rules in `src/modules/order-safety/` and the hospital's own list in `drug_interactions`. No outside service is asked                               |
| Stock                          | One row for each batch in `medications`. Dispensing takes from it in the same step                                                                                  |
| Ordering                       | The pharmacist makes an order on **Suppliers**, copies it, and sends it to the supplier themselves. The app keeps the order in `purchase_orders`                    |
| Delivery                       | The pharmacist writes down what came, with batch and expiry date. The stock goes up                                                                                 |
| Refill                         | The patient asks in the portal. The pharmacist answers. Requests are in `prescription_refill_requests`                                                              |
| Medicine bought outside        | At a discharge the pharmacist can mark a medicine **Buys outside**. The app does not know whether it was bought                                                     |

The steps are in the [Pharmacist guide](../workflows/pharmacist.md).

## What does not exist

- Sending a prescription to another pharmacy.
- Sending an order to a supplier, or reading prices and stock from one.
- Reading barcodes.
- A printed register of controlled medicines.
- Insurance checks for medicines.

## If it is built one day

- The pharmacist's check comes first. Nothing leaves the hospital before it.
- An outside interaction service adds to the built-in rules. When it does not answer, the prescription is not sent, as today.
- The key of the connection stays on the server.
- Write an ADR first.
