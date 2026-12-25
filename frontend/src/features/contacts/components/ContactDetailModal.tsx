"use client";

import { Modal } from "@/components/ui/Modal";
import type { CustomerCreditMovement } from "@/lib/db";
import type { ContactRow } from "../contacts-filter";
import { ContactDetailPanel } from "./ContactDetailPanel";

interface ContactDetailModalProps {
  contact: ContactRow | null;
  isOpen: boolean;
  onClose: () => void;
  businessName: string;
  movements: CustomerCreditMovement[];
  canRecordPayment: boolean;
  canReceiveStock: boolean;
  onRecordPayment?: (contact: ContactRow) => void;
  onSendDebtorReminder?: (contact: ContactRow) => void;
  onShareStatement?: (contact: ContactRow) => void;
}

/**
 * Mobile contact bottom sheet sharing the exact presentation and actions of the desktop detail pane.
 */
export function ContactDetailModal({
  contact,
  isOpen,
  onClose,
  businessName,
  movements,
  canRecordPayment,
  canReceiveStock,
  onRecordPayment,
  onSendDebtorReminder,
  onShareStatement,
}: ContactDetailModalProps) {
  if (!contact) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Contact details" variant="sheet">
      <ContactDetailPanel
        contact={contact}
        businessName={businessName}
        movements={movements}
        canRecordPayment={canRecordPayment}
        canReceiveStock={canReceiveStock}
        onRecordPayment={onRecordPayment ? () => onRecordPayment(contact) : undefined}
        onSendReminder={onSendDebtorReminder ? () => onSendDebtorReminder(contact) : undefined}
        onShareStatement={onShareStatement ? () => onShareStatement(contact) : undefined}
        onNavigate={onClose}
        maxMovements={5}
      />
    </Modal>
  );
}
