# Returned goods

## S1

Customers send goods back with the prepaid label included in the original parcel. The Warehouse technician books the parcel in against the order number.

## S2

The Warehouse technician opens and inspects every returned item, whatever its value, and compares it with the order.

## S3

The date and time of the inspection are entered in the inspected_at field of the refund.

## S4

For a complete bicycle, the Warehouse technician reads the number stamped on the frame and copies it into the serial_number field of the refund.

## S5

When something listed on the order is missing from the returned parcel, the refund is set to the status awaiting_parts until the customer sends the rest.

## S6

Goods in saleable condition go back to stock. Goods that cannot be sold go to the workshop bin for spares.
