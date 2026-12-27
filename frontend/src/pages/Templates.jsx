import { useMemo, useState } from "react";

import { useTemplates } from "../hooks/useTemplates";
import TemplateCard from "../components/TemplateCard";
import EditTemplateModal from "../components/EditTemplateModal";

import "../styles/Templates.css";

export default function Templates() {
    const {
        templates,
        loading,
        editTemplate,
        syncing,
        syncError,
        pendingCount,
        isOffline,
    } = useTemplates();

    const [search, setSearch] = useState("");

    const [category, setCategory] = useState("All");

    const [selectedTemplate, setSelectedTemplate] =
        useState(null);

    const [isEditOpen, setIsEditOpen] =
        useState(false);

    const openEditModal = (template) => {
        setSelectedTemplate(template);
        setIsEditOpen(true);
    };

    const closeEditModal = () => {
        setSelectedTemplate(null);
        setIsEditOpen(false);
    };

    
    const filteredTemplates = useMemo(() => {

        const keyword = search
            .toLowerCase()
            .trim();

        return templates.filter((template) => {

            const matchesSearch =
                (template.title || "")
                    .toLowerCase()
                    .includes(keyword);

            const matchesCategory =
                category === "All" ||
                template.category === category;

            return (
                matchesSearch &&
                matchesCategory
            );

        });

    }, [
        templates,
        search,
        category,
    ]);


    if (loading) {
        return (
            <div className="templates-loading">
                Loading Templates...
            </div>
        );
    }

    return (
        <>
            <div className="templates-page">

                {/* Header */}

                <div className="templates-header">

                    <div>

                        <h1>📋 Templates</h1>

                        <p>
                            Save once. Use forever.
                        </p>


                    <div
                    className="templates-sync-status"
                    role="status"
                    >
                    {isOffline ? (
                        <span className="templates-offline">
                        Offline mode
                        </span>

                    ) : syncing ? (
                        <span>
                        Synchronizing...
                        </span>

                    ) : syncError ? (
                        <span className="templates-offline">
                        Sync postponed
                        </span>

                    ) : null}

                    {pendingCount > 0 && (
                        <span className="templates-pending-count">
                        {pendingCount} pending
                        </span>
                    )}
                    </div>


                    </div>

                    <div className="template-count">

                        <span>
                            {templates.length}
                        </span>

                        <small>Total</small>

                    </div>

                </div>

                {/* Search */}

                <div className="search-box">

                    <span>🔍</span>

                    <input
                        className="template-search"
                        placeholder="Search templates..."
                        value={search}
                        onChange={(e) =>
                            setSearch(
                                e.target.value
                            )
                        }
                    />

                </div>

                {/* Category Tabs */}

                <div className="category-tabs">

                    {[
                        {
                            label: "All",
                            icon: "✨",
                        },
                        {
                            label: "Work",
                            icon: "💼",
                        },
                        {
                            label: "Study",
                            icon: "📚",
                        },
                        {
                            label: "Health",
                            icon: "❤️",
                        },
                        {
                            label: "Personal",
                            icon: "👤",
                        },
                    ].map((item) => (

                        <button
                            key={item.label}
                            type="button"
                            className={
                                category === item.label
                                    ? "active"
                                    : ""
                            }
                            aria-pressed={
                                category === item.label
                            }
                            onClick={() =>
                                setCategory(item.label)
                            }
                        >
                            {item.icon} {item.label}
                        </button>

                    ))}

                </div>

                {/* Template List */}

                <div className="template-list">

                    {filteredTemplates.length ===
                    0 ? (

                        
                        <div className="empty-template">

                            <h2>
                                {templates.length === 0
                                    ? "No Templates Yet"
                                    : "No Matching Templates"}
                            </h2>

                            <p>
                                {templates.length === 0
                                    ? "Save your first task as a template and reuse it anytime."
                                    : "Try a different search or category."}
                            </p>

                        </div>


                    ) : (

                        filteredTemplates.map(
                            (template) => (

                                <TemplateCard
                                    key={
                                        template._id
                                    }
                                    template={
                                        template
                                    }
                                    openEditModal={
                                        openEditModal
                                    }
                                />

                            )
                        )

                    )}

                </div>

            </div>

            {/* Edit Modal */}

            {isEditOpen && selectedTemplate && (
            <EditTemplateModal
                key={selectedTemplate._id}
                isOpen={isEditOpen}
                template={selectedTemplate}
                onClose={closeEditModal}
                editTemplate={editTemplate}
            />
            )}
        </>
    );
}