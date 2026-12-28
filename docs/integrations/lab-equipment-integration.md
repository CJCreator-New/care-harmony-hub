# Laboratory equipment

**No analyser is connected to the app.** Nothing is read from a machine or sent to one. This page says what the app does today and what a connection would have to respect.

## What the app does today

1. A doctor orders the test. The lab technician sees it on **Laboratory**.
2. The lab technician runs the sample on the analyser and types the values into **Enter result**. The person compares them with the printout; the app cannot.
3. For the panels it knows, the app compares each value with the normal and critical range for the patient's age and sex. The ranges are in `src/modules/critical-lab-escalation/`.
4. The server function `critical-lab-check` compares the values again and sends the notices for a critical result. See [the telephone procedure](../operations/CRITICAL_RESULT_ESCALATION_SOP.md).

The order, the sample, the result and the read-back are kept in `lab_orders`. The steps are in the [Lab Technician guide](../workflows/lab_technician.md).

Scanners are not connected either. The radiology report can hold a link to the images in the hospital's own image system. See [Radiology](../workflows/radiology.md).

## What does not exist

- Reading results from an analyser, in any format, or importing a result file.
- Sending orders to an analyser, and barcodes or labels for tubes.
- Quality control, calibration and reagent stock.

The folder `supabase/functions/` has a function called `lab-automation`. The app does not call it, and it is not connected to a machine.

## If it is built one day

- A value from a machine takes the same way as a typed one: the same ranges, the same server check, the same read-back.
- A lab technician confirms the patient and the result before a doctor sees it.
- The key of the connection stays on the server, and the machine writes to one hospital only.
- Write an ADR first.
